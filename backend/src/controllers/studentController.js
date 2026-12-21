const StudentProfile = require('../models/StudentProfile');
const Job = require('../models/Job');
const Company = require('../models/Company');
const Application = require('../models/Application');
const EligibilityCorrectionRequest = require('../models/EligibilityCorrectionRequest');
const EligibilityService = require('../services/eligibilityService');
const MatchingService = require('../services/matchingService');
const SkillEvidenceService = require('../services/skillEvidenceService');
const ApplicationWorkflowService = require('../services/applicationWorkflowService');
const PRSService = require('../services/prsService');
const ResponseHandler = require('../utils/responseHandler');
const asyncHandler = require('../utils/asyncHandler');
const { SUCCESS_MESSAGES, APPLICATION_STATUS } = require('../config/constants');

function collectStudentSkills(student) {
  if (!student?.skills) return [];
  return [
    ...(student.skills.technical || []),
    ...(student.skills.programming || []),
    ...(student.skills.frameworks || []),
    ...(student.skills.databases || []),
    ...(student.skills.tools || [])
  ];
}

class StudentController {
  // Helper function to ensure student profile exists
  static async ensureStudentProfile(userId, guestSessionId = null) {
    let student = await StudentProfile.findOne({ userId });

    if (!student) {
      const uniqueRollNumber = `TEMP${Date.now().toString().slice(-6)}`;
      student = new StudentProfile({
        userId,
        guestSessionId,
        personalInfo: {
          firstName: 'Student',
          lastName: 'User',
          rollNumber: uniqueRollNumber,
          branch: 'CSE',
          batch: 2028,
          phone: '0000000000',
          currentSemester: 6
        },
        academics: {
          cgpa: 6.5,
          backlogs: 0,
          tenthMarks: 85.0,
          twelfthMarks: 88.0
        },
        skills: {
          technical: [],
          programming: [],
          frameworks: [],
          databases: [],
          tools: []
        },
        experience: [],
        projects: []
      });
      await student.save();
    }

    return student;
  }

  // Get student profile
  static getProfile = asyncHandler(async (req, res) => {
    const profile = await StudentProfile.findOne({ userId: req.user._id })
      .populate('userId', 'email');

    if (!profile) {
      return ResponseHandler.notFound(res, 'Profile not found');
    }

    return ResponseHandler.success(res, profile, 'Profile retrieved successfully');
  });

  // Update student profile
  static updateProfile = asyncHandler(async (req, res) => {
    if (req.body.personalInfo?.rollNumber) {
      const existingProfile = await StudentProfile.findOne({
        'personalInfo.rollNumber': req.body.personalInfo.rollNumber,
        userId: { $ne: req.user._id }
      });

      if (existingProfile) {
        return ResponseHandler.conflict(res, 'Roll number already exists. Please use a different roll number.');
      }
    }

    const existing = await StudentProfile.findOne({ userId: req.user._id });
    const updatePayload = { ...req.body };

    // Increment resume version if resume text changed
    if (req.body.resume?.text !== undefined && req.body.resume.text !== existing?.resume?.text) {
      updatePayload.resume = {
        ...(existing?.resume?.toObject?.() || {}),
        ...req.body.resume,
        version: (existing?.resume?.version || 0) + 1,
        uploadedAt: new Date()
      };
    }

    const profile = await StudentProfile.findOneAndUpdate(
      { userId: req.user._id },
      updatePayload,
      { new: true, upsert: true }
    );

    const prsResult = await PRSService.calculatePRS(req.user._id);
    await StudentProfile.findOneAndUpdate(
      { userId: req.user._id },
      { placementReadinessScore: prsResult.score }
    );

    return ResponseHandler.updated(res, profile, SUCCESS_MESSAGES.PROFILE_UPDATED);
  });

  // GET /student/jobs/eligible (Priority 02: strictly eligible jobs only)
  static getEligibleJobs = asyncHandler(async (req, res) => {
    const student = await StudentController.ensureStudentProfile(
      req.user._id,
      req.user.guestSessionId || null
    );
    const jobs = await EligibilityService.getEligibleJobs(req.user._id, {
      guestSessionId: req.user.guestSessionId || null
    });

    const studentSkills = collectStudentSkills(student);
    const resumeText = student.resume?.text || '';

    const enriched = jobs.map((job) => {
      const skillEvidence = SkillEvidenceService.extractEvidence(
        resumeText,
        job.eligibility?.requiredSkills || [],
        studentSkills
      );
      return {
        ...job,
        skillEvidence
      };
    });

    return ResponseHandler.success(res, enriched, 'Eligible jobs retrieved successfully');
  });

  // GET /student/jobs/browse (Separate browse option showing all active jobs + rule outcomes)
  static browseJobs = asyncHandler(async (req, res) => {
    const student = await StudentController.ensureStudentProfile(
      req.user._id,
      req.user.guestSessionId || null
    );
    const jobs = await EligibilityService.getBrowseJobs(req.user._id, {
      guestSessionId: req.user.guestSessionId || null
    });

    const studentSkills = collectStudentSkills(student);
    const resumeText = student.resume?.text || '';

    const enriched = jobs.map((job) => {
      const skillEvidence = SkillEvidenceService.extractEvidence(
        resumeText,
        job.eligibility?.requiredSkills || [],
        studentSkills
      );
      return {
        ...job,
        skillEvidence
      };
    });

    return ResponseHandler.success(res, enriched, 'All active jobs retrieved successfully');
  });

  // POST /student/jobs/:jobId/apply (Priority 01 & 02: uses StudentProfile._id + unified eligibility + idempotent receipt)
  static applyForJob = asyncHandler(async (req, res) => {
    const { jobId } = req.params;
    const { coverLetter, skillConfirmations } = req.body || {};

    const student = await StudentProfile.findOne({ userId: req.user._id });
    if (!student) {
      return ResponseHandler.notFound(res, 'Student profile not found. Please complete your profile first.');
    }

    const job = await Job.findById(jobId).populate('companyId');
    if (!job) {
      return ResponseHandler.notFound(res, 'Job not found');
    }

    // Tenant/guest isolation check
    if ((job.guestSessionId || null) !== (req.user.guestSessionId || null)) {
      return ResponseHandler.forbidden(res, 'Cannot access job outside your session');
    }

    // Idempotent duplicate handling: double-click or repeat submission returns the existing receipt
    const existingApplication = await Application.findOne({
      studentId: student._id,
      jobId
    })
      .populate('jobId')
      .populate('companyId')
      .populate('interviewRounds');

    if (existingApplication) {
      return ResponseHandler.success(
        res,
        {
          application: existingApplication,
          receiptId: existingApplication.receiptId,
          duplicate: true
        },
        'Application already submitted; returning existing receipt'
      );
    }

    // Unified rule check on server
    const evaluation = EligibilityService.evaluateEligibility(student, job);
    if (!evaluation.eligible) {
      return res.status(403).json({
        success: false,
        message: evaluation.reasons[0] || 'Not eligible for this job',
        data: {
          evaluation,
          keepDraft: true
        }
      });
    }

    // Extract skill evidence (missing skill evidence never blocks Apply)
    const studentSkills = collectStudentSkills(student);
    const resumeText = student.resume?.text || '';
    const evidence = SkillEvidenceService.extractEvidence(
      resumeText,
      job.eligibility?.requiredSkills || [],
      studentSkills
    );

    // Apply optional student confirmations/skips on skill evidence
    const evidenceItems = evidence.items.map((item) => {
      const override = Array.isArray(skillConfirmations)
        ? skillConfirmations.find(
            (c) => c.skill?.toLowerCase() === item.skill.toLowerCase()
          )
        : null;
      if (override && (override.status === 'confirmed' || override.status === 'skipped')) {
        return {
          ...item,
          status: override.status,
          studentNote: override.note || item.studentNote
        };
      }
      return item;
    });

    const eligibilityScore = EligibilityService.calculateEligibilityScore(student, job);
    const skillMatchScore = evidence.score;
    const prsResult = await PRSService.calculatePRS(req.user._id);
    const overallScore = MatchingService.calculateOverallScore(
      eligibilityScore,
      skillMatchScore,
      prsResult.score || 0
    );

    const application = new Application({
      studentId: student._id, // Priority 01: StudentProfile._id, NOT req.user._id
      jobId: job._id,
      companyId: job.companyId._id || job.companyId,
      guestSessionId: req.user.guestSessionId || null,
      version: 1,
      applicationData: {
        coverLetter: coverLetter || ''
      },
      ruleSnapshot: {
        ruleVersion: job.ruleVersion || 1,
        minimumCGPA: job.eligibility?.minimumCGPA,
        branches: job.eligibility?.branches || [],
        allowBacklogs: job.eligibility?.allowBacklogs,
        maxBacklogs: job.eligibility?.maxBacklogs,
        batch: job.eligibility?.batch || [],
        requiredSkills: job.eligibility?.requiredSkills || [],
        applicationDeadline: job.applicationDeadline,
        capturedAt: new Date()
      },
      resumeSnapshot: {
        version: student.resume?.version || 1,
        filename: student.resume?.filename || 'sample-resume.txt',
        text: resumeText,
        isSelfReported: Boolean(student.resume?.isSelfReported),
        capturedAt: new Date()
      },
      skillEvidence: evidenceItems,
      skillEvidenceSummary: {
        matchedCount: evidence.matchedCount,
        totalRequired: evidence.totalRequired,
        label: evidence.label
      },
      eligibilityScore,
      skillMatchScore,
      overallScore,
      status: APPLICATION_STATUS.APPLIED,
      appliedAt: new Date(),
      timeline: [
        {
          actorId: req.user._id,
          actorRole: 'student',
          previousState: null,
          newState: APPLICATION_STATUS.APPLIED,
          status: APPLICATION_STATUS.APPLIED,
          reason: 'Initial submission',
          studentMessage: `Application submitted for ${job.jobDetails?.title || 'job'}.`,
          date: new Date(),
          notes: 'Application submitted'
        }
      ]
    });

    await application.save();

    // Update job stats
    await Job.findByIdAndUpdate(job._id, { $inc: { 'stats.totalApplications': 1 } });

    // Idempotent notifications for student and company
    await ApplicationWorkflowService.createNotification({
      recipientUserId: req.user._id,
      recipientRole: 'student',
      guestSessionId: req.user.guestSessionId || null,
      eventKey: `app-submitted-student-${application._id}`,
      type: 'application_submitted',
      title: 'Application submitted',
      message: `Receipt ${application.receiptId}: Your application for ${job.jobDetails?.title} is now Applied.`,
      applicationId: application._id,
      jobId: job._id
    });

    const companyDoc = await Company.findById(job.companyId._id || job.companyId);
    if (companyDoc?.userId) {
      await ApplicationWorkflowService.createNotification({
        recipientUserId: companyDoc.userId,
        recipientRole: 'company',
        guestSessionId: req.user.guestSessionId || null,
        eventKey: `app-submitted-company-${application._id}`,
        type: 'application_submitted',
        title: 'New application received',
        message: `${student.personalInfo.firstName} ${student.personalInfo.lastName} applied for ${job.jobDetails?.title}.`,
        applicationId: application._id,
        jobId: job._id
      });
    }

    const populated = await Application.findById(application._id)
      .populate('jobId')
      .populate('companyId')
      .populate('interviewRounds');

    return ResponseHandler.created(
      res,
      {
        application: populated,
        receiptId: populated.receiptId,
        duplicate: false
      },
      'Application submitted successfully'
    );
  });

  // GET /student/applications (Priority 01: query by StudentProfile._id; strip internalNotes)
  static getApplications = asyncHandler(async (req, res) => {
    const student = await StudentProfile.findOne({ userId: req.user._id });
    if (!student) {
      return ResponseHandler.success(res, [], 'Applications retrieved successfully');
    }

    const applications = await Application.find({ studentId: student._id })
      .select('-internalNotes')
      .populate('jobId')
      .populate('companyId')
      .populate('interviewRounds')
      .sort({ appliedAt: -1 });

    return ResponseHandler.success(res, applications, 'Applications retrieved successfully');
  });

  // POST /student/applications/:applicationId/withdraw
  static withdrawApplication = asyncHandler(async (req, res) => {
    const { applicationId } = req.params;
    const { reason } = req.body || {};

    const student = await StudentProfile.findOne({ userId: req.user._id });
    if (!student) {
      return ResponseHandler.notFound(res, 'Student profile not found');
    }

    const application = await Application.findById(applicationId).populate('jobId');
    if (!application) {
      return ResponseHandler.notFound(res, 'Application not found');
    }

    if (application.studentId.toString() !== student._id.toString()) {
      return ResponseHandler.forbidden(res, 'You can only withdraw your own application');
    }

    try {
      await ApplicationWorkflowService.transitionApplication({
        application,
        nextState: APPLICATION_STATUS.WITHDRAWN,
        actorUser: req.user,
        reason: reason || 'Withdrawn by student'
      });
    } catch (err) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message
      });
    }

    await ApplicationWorkflowService.createNotification({
      recipientUserId: req.user._id,
      recipientRole: 'student',
      guestSessionId: req.user.guestSessionId || null,
      eventKey: `app-withdrawn-student-${application._id}-v${application.version}`,
      type: 'application_withdrawn',
      title: 'Application withdrawn',
      message: `Your application (${application.receiptId}) for ${application.jobId?.jobDetails?.title || 'this job'} has been withdrawn.`,
      applicationId: application._id,
      jobId: application.jobId?._id
    });

    const companyDoc = await Company.findById(application.companyId);
    if (companyDoc?.userId) {
      await ApplicationWorkflowService.createNotification({
        recipientUserId: companyDoc.userId,
        recipientRole: 'company',
        guestSessionId: req.user.guestSessionId || null,
        eventKey: `app-withdrawn-company-${application._id}-v${application.version}`,
        type: 'application_withdrawn',
        title: 'Applicant withdrew',
        message: `${student.personalInfo.firstName} ${student.personalInfo.lastName} withdrew their application (${application.receiptId}).`,
        applicationId: application._id,
        jobId: application.jobId?._id
      });
    }

    const updated = await Application.findById(application._id)
      .select('-internalNotes')
      .populate('jobId')
      .populate('companyId')
      .populate('interviewRounds');

    return ResponseHandler.success(res, updated, 'Application withdrawn successfully');
  });

  // POST /student/eligibility-corrections
  static requestEligibilityCorrection = asyncHandler(async (req, res) => {
    const { jobId, field, currentValue, requestedValue, reason } = req.body || {};
    const student = await StudentProfile.findOne({ userId: req.user._id });
    if (!student) {
      return ResponseHandler.notFound(res, 'Student profile not found');
    }
    if (!jobId || !field || !reason) {
      return ResponseHandler.badRequest(res, 'jobId, field, and reason are required');
    }

    const correction = await EligibilityCorrectionRequest.create({
      studentId: student._id,
      jobId,
      guestSessionId: req.user.guestSessionId || null,
      field,
      currentValue: currentValue !== undefined ? String(currentValue) : '',
      requestedValue: requestedValue !== undefined ? String(requestedValue) : '',
      reason
    });

    return ResponseHandler.created(res, correction, 'Correction request submitted to placement office');
  });

  // GET /student/dashboard (Priority 01 & 04: uses student._id and status === 'selected')
  static getDashboardData = asyncHandler(async (req, res) => {
    const student = await StudentController.ensureStudentProfile(
      req.user._id,
      req.user.guestSessionId || null
    );
    const applications = await Application.find({ studentId: student._id })
      .select('-internalNotes')
      .populate('jobId')
      .populate('companyId')
      .populate('interviewRounds')
      .sort({ appliedAt: -1 });

    const eligibleJobs = await EligibilityService.getEligibleJobs(req.user._id, {
      guestSessionId: req.user.guestSessionId || null
    });

    const selectedApplications = applications.filter(
      (app) => app.status === APPLICATION_STATUS.SELECTED
    ).length;

    const stats = {
      totalApplications: applications.length,
      pendingApplications: applications.filter((app) =>
        [APPLICATION_STATUS.APPLIED, APPLICATION_STATUS.UNDER_REVIEW].includes(app.status)
      ).length,
      shortlistedApplications: applications.filter(
        (app) => app.status === APPLICATION_STATUS.SHORTLISTED
      ).length,
      interviewsScheduled: applications.filter(
        (app) => app.status === APPLICATION_STATUS.INTERVIEW_SCHEDULED
      ).length,
      selectedApplications,
      offersReceived: selectedApplications, // consistent alias
      eligibleJobs: eligibleJobs.length,
      placementReadinessScore: student?.placementReadinessScore || 0
    };

    return ResponseHandler.success(
      res,
      {
        stats,
        recentApplications: applications.slice(0, 5),
        profile: student
      },
      'Dashboard data retrieved successfully'
    );
  });

  // Get placement readiness score
  static getPRS = asyncHandler(async (req, res) => {
    const result = await PRSService.calculatePRS(req.user._id);
    const breakdown = await PRSService.getPRSBreakdown(req.user._id);

    return ResponseHandler.success(
      res,
      {
        score: result.score,
        breakdown: result.breakdown || breakdown
      },
      'PRS calculated successfully'
    );
  });
}

module.exports = StudentController;
