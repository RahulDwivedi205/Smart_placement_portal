const mongoose = require('mongoose');
const Company = require('../models/Company');
const Job = require('../models/Job');
const Application = require('../models/Application');
const InterviewRound = require('../models/InterviewRound');
const StudentProfile = require('../models/StudentProfile');
const EligibilityService = require('../services/eligibilityService');
const ApplicationWorkflowService = require('../services/applicationWorkflowService');
const ResponseHandler = require('../utils/responseHandler');
const asyncHandler = require('../utils/asyncHandler');
const { SUCCESS_MESSAGES, APPLICATION_STATUS } = require('../config/constants');

function validateJobPayload(body, isPublishing) {
  const errors = [];
  if (isPublishing) {
    if (!body.jobDetails?.title?.trim()) errors.push('Job title is required');
    if (!body.jobDetails?.description?.trim()) errors.push('Job description is required');
    if (!body.jobDetails?.location?.trim()) errors.push('Location is required');
    if (!body.applicationDeadline) {
      errors.push('Application deadline is required');
    } else if (new Date(body.applicationDeadline) <= new Date()) {
      errors.push('Application deadline must be in the future');
    }
    const minCgpa = Number(body.eligibility?.minimumCGPA);
    if (Number.isNaN(minCgpa) || minCgpa < 0 || minCgpa > 10) {
      errors.push('Minimum CGPA must be between 0 and 10');
    }
    const allowBacklogs = Boolean(body.eligibility?.allowBacklogs);
    const maxBacklogs = Number(body.eligibility?.maxBacklogs ?? 0);
    if (!allowBacklogs && maxBacklogs > 0) {
      errors.push('Contradictory backlog rule: maxBacklogs cannot be > 0 when allowBacklogs is false');
    }
    if (allowBacklogs && maxBacklogs < 0) {
      errors.push('Max backlogs cannot be negative');
    }
    const ctc = Number(body.package?.ctc ?? 0);
    const stipend = Number(body.package?.stipend ?? 0);
    if (ctc < 0 || stipend < 0) {
      errors.push('Compensation cannot be negative');
    }
  }
  return errors;
}

class CompanyController {
  static async ensureCompanyProfile(userId, guestSessionId = null) {
    let company = await Company.findOne({ userId });
    if (!company) {
      company = new Company({
        userId,
        guestSessionId,
        companyInfo: {
          name: 'Your Company Name',
          industry: 'Technology',
          size: 'medium'
        },
        hrDetails: {
          name: 'HR Manager',
          phone: '0000000000'
        }
      });
      await company.save();
    }
    return company;
  }

  static getProfile = asyncHandler(async (req, res) => {
    let company = await Company.findOne({ userId: req.user._id }).populate('userId', 'email');
    if (!company) {
      company = await CompanyController.ensureCompanyProfile(
        req.user._id,
        req.user.guestSessionId || null
      );
      company = await Company.findById(company._id).populate('userId', 'email');
    }
    return ResponseHandler.success(res, company, 'Company profile retrieved successfully');
  });

  static updateProfile = asyncHandler(async (req, res) => {
    const company = await Company.findOneAndUpdate(
      { userId: req.user._id },
      req.body,
      { new: true, upsert: true }
    );
    return ResponseHandler.updated(res, company, SUCCESS_MESSAGES.PROFILE_UPDATED);
  });

  // Create a new job posting (requires verified company to publish as 'active')
  static createJob = asyncHandler(async (req, res) => {
    const company = await CompanyController.ensureCompanyProfile(
      req.user._id,
      req.user.guestSessionId || null
    );

    const requestedStatus = req.body.status || 'draft';
    if (requestedStatus === 'active' && !company.isVerified) {
      return ResponseHandler.forbidden(
        res,
        'Employer must be verified by the placement office before publishing an active job'
      );
    }

    const errors = validateJobPayload(req.body, requestedStatus === 'active');
    if (errors.length > 0) {
      return ResponseHandler.badRequest(res, errors.join('; '), errors);
    }

    const job = new Job({
      ...req.body,
      companyId: company._id,
      guestSessionId: req.user.guestSessionId || null,
      status: requestedStatus,
      ruleVersion: 1
    });

    await job.save();
    return ResponseHandler.created(res, job, 'Job created successfully');
  });

  static getJobs = asyncHandler(async (req, res) => {
    const company = await CompanyController.ensureCompanyProfile(
      req.user._id,
      req.user.guestSessionId || null
    );
    const jobs = await Job.find({ companyId: company._id }).sort({ createdAt: -1 });
    return ResponseHandler.success(res, jobs, 'Jobs retrieved successfully');
  });

  static getJob = asyncHandler(async (req, res) => {
    const { jobId } = req.params;
    const company = await CompanyController.ensureCompanyProfile(
      req.user._id,
      req.user.guestSessionId || null
    );
    const job = await Job.findOne({ _id: jobId, companyId: company._id });
    if (!job) {
      return ResponseHandler.notFound(res, 'Job not found');
    }
    return ResponseHandler.success(res, job, 'Job retrieved successfully');
  });

  static updateJob = asyncHandler(async (req, res) => {
    const { jobId } = req.params;
    const company = await CompanyController.ensureCompanyProfile(
      req.user._id,
      req.user.guestSessionId || null
    );

    const existingJob = await Job.findOne({ _id: jobId, companyId: company._id });
    if (!existingJob) {
      return ResponseHandler.notFound(res, 'Job not found');
    }

    const nextStatus = req.body.status || existingJob.status;
    if (nextStatus === 'active' && !company.isVerified) {
      return ResponseHandler.forbidden(
        res,
        'Employer must be verified by the placement office before publishing an active job'
      );
    }

    const merged = {
      ...existingJob.toObject(),
      ...req.body,
      jobDetails: { ...existingJob.jobDetails?.toObject?.(), ...req.body.jobDetails },
      package: { ...existingJob.package?.toObject?.(), ...req.body.package },
      eligibility: { ...existingJob.eligibility?.toObject?.(), ...req.body.eligibility }
    };

    const errors = validateJobPayload(merged, nextStatus === 'active');
    if (errors.length > 0) {
      return ResponseHandler.badRequest(res, errors.join('; '), errors);
    }

    const updateDoc = { ...req.body };
    const existingAppsCount = await Application.countDocuments({ jobId: existingJob._id });
    if (req.body.eligibility && existingAppsCount > 0) {
      updateDoc.previousEligibility = existingJob.eligibility;
      updateDoc.ruleVersion = (existingJob.ruleVersion || 1) + 1;
      updateDoc.ruleChangeFlagged = true;
    }

    const job = await Job.findOneAndUpdate(
      { _id: jobId, companyId: company._id },
      updateDoc,
      { new: true }
    );

    return ResponseHandler.updated(res, job, 'Job updated successfully');
  });

  static deleteJob = asyncHandler(async (req, res) => {
    const { jobId } = req.params;
    const company = await CompanyController.ensureCompanyProfile(
      req.user._id,
      req.user.guestSessionId || null
    );
    const job = await Job.findOneAndDelete({ _id: jobId, companyId: company._id });
    if (!job) {
      return ResponseHandler.notFound(res, 'Job not found');
    }
    return ResponseHandler.deleted(res, 'Job deleted successfully');
  });

  // GET /company/jobs/:jobId/applications (filter by stage, paginate 20/page, oldest pending first)
  static getJobApplications = asyncHandler(async (req, res) => {
    const { jobId } = req.params;
    const { stage } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));

    const company = await Company.findOne({ userId: req.user._id });
    if (!company) {
      return ResponseHandler.notFound(res, 'Company profile not found');
    }

    const job = await Job.findOne({ _id: jobId, companyId: company._id });
    if (!job) {
      return ResponseHandler.notFound(res, 'Job not found');
    }

    const query = { jobId };
    if (stage && stage !== 'all') {
      query.status = stage;
    }

    const total = await Application.countDocuments(query);
    const applications = await Application.find(query)
      .populate({
        path: 'studentId',
        populate: { path: 'userId', select: 'email' }
      })
      .populate('interviewRounds')
      .sort({ appliedAt: 1 }) // oldest pending first
      .skip((page - 1) * limit)
      .limit(limit);

    return ResponseHandler.success(
      res,
      {
        applications,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit))
        }
      },
      'Job applications retrieved successfully'
    );
  });

  static getEligibleStudents = asyncHandler(async (req, res) => {
    const { jobId } = req.params;
    const company = await Company.findOne({ userId: req.user._id });
    if (!company) {
      return ResponseHandler.notFound(res, 'Company profile not found');
    }
    const job = await Job.findOne({ _id: jobId, companyId: company._id });
    if (!job) {
      return ResponseHandler.notFound(res, 'Job not found');
    }

    const eligibleStudents = await EligibilityService.getEligibleStudents(jobId);
    return ResponseHandler.success(res, eligibleStudents, 'Eligible students retrieved successfully');
  });

  // PUT /company/applications/:applicationId/status (ownership + expectedVersion + transition service)
  static updateApplicationStatus = asyncHandler(async (req, res) => {
    const { applicationId } = req.params;
    const { status, reason, studentMessage, internalNote, version, feedback } = req.body || {};

    const company = await Company.findOne({ userId: req.user._id });
    if (!company) {
      return ResponseHandler.notFound(res, 'Company profile not found');
    }

    const application = await Application.findById(applicationId)
      .populate('jobId')
      .populate('studentId');

    if (!application) {
      return ResponseHandler.notFound(res, 'Application not found');
    }

    if (application.companyId.toString() !== company._id.toString()) {
      return ResponseHandler.forbidden(res, 'Unauthorized: application does not belong to your company');
    }

    // If only adding an internal note without changing status
    if (!status && internalNote) {
      application.internalNotes.push({
        authorId: req.user._id,
        authorRole: 'company',
        note: internalNote.trim(),
        createdAt: new Date()
      });
      await application.save();
      const updatedNoteOnly = await Application.findById(application._id)
        .populate({ path: 'studentId', populate: { path: 'userId', select: 'email' } })
        .populate('interviewRounds');
      return ResponseHandler.success(res, updatedNoteOnly, 'Internal note saved');
    }

    try {
      await ApplicationWorkflowService.transitionApplication({
        application,
        nextState: status,
        actorUser: req.user,
        reason: reason || feedback || '',
        studentMessage,
        internalNote,
        expectedVersion: version
      });
    } catch (err) {
      return res.status(err.statusCode || 400).json({
        success: false,
        code: err.code,
        message: err.message
      });
    }

    const studentProfile = await StudentProfile.findById(application.studentId._id || application.studentId);
    if (studentProfile?.userId) {
      await ApplicationWorkflowService.createNotification({
        recipientUserId: studentProfile.userId,
        recipientRole: 'student',
        guestSessionId: application.guestSessionId || null,
        eventKey: `app-status-${application._id}-v${application.version}`,
        type: 'status_changed',
        title: `Application ${status.replace(/_/g, ' ')}`,
        message: `Your application (${application.receiptId}) for ${application.jobId?.jobDetails?.title || 'this role'} is now ${status.replace(/_/g, ' ')}.`,
        applicationId: application._id,
        jobId: application.jobId?._id
      });
    }

    const populated = await Application.findById(application._id)
      .populate({ path: 'studentId', populate: { path: 'userId', select: 'email' } })
      .populate('interviewRounds');

    return ResponseHandler.success(res, populated, 'Application status updated successfully');
  });

  // POST /company/applications/:applicationId/interview (Priority 03 Repair)
  static scheduleInterview = asyncHandler(async (req, res) => {
    const { applicationId } = req.params;
    const {
      roundNumber,
      roundName,
      type = 'technical',
      startAt,
      scheduledAt,
      duration = 45,
      timezone = 'Asia/Kolkata',
      interviewer,
      interviewerEmail,
      meetingLink,
      venue,
      instructions,
      version,
      rescheduleRoundId
    } = req.body || {};

    const startInstant = new Date(startAt || scheduledAt);
    if (!startAt && !scheduledAt) {
      return ResponseHandler.badRequest(res, 'Interview start date/time is required');
    }
    if (Number.isNaN(startInstant.getTime()) || startInstant <= new Date()) {
      return ResponseHandler.badRequest(res, 'Interview start time must be in the future');
    }
    const durationMins = Number(duration);
    if (Number.isNaN(durationMins) || durationMins < 15 || durationMins > 480) {
      return ResponseHandler.badRequest(res, 'Duration must be between 15 and 480 minutes');
    }
    if (!interviewer || !String(interviewer).trim()) {
      return ResponseHandler.badRequest(res, 'Named interviewer is required');
    }
    if ((!meetingLink || !String(meetingLink).trim()) && (!venue || !String(venue).trim())) {
      return ResponseHandler.badRequest(res, 'A meeting link or physical venue is required');
    }

    const endInstant = new Date(startInstant.getTime() + durationMins * 60000);

    const company = await Company.findOne({ userId: req.user._id });
    if (!company) {
      return ResponseHandler.notFound(res, 'Company profile not found');
    }

    const application = await Application.findById(applicationId)
      .populate('jobId')
      .populate('studentId');

    if (!application) {
      return ResponseHandler.notFound(res, 'Application not found');
    }
    if (application.companyId.toString() !== company._id.toString()) {
      return ResponseHandler.forbidden(res, 'Unauthorized');
    }

    // Stale version check before booking
    if (version !== undefined && Number(version) !== Number(application.version || 1)) {
      const msg =
        application.status === APPLICATION_STATUS.WITHDRAWN
          ? 'This application was withdrawn'
          : 'Application changed since you opened it. Please reload.';
      return res.status(409).json({ success: false, code: 'STALE_VERSION', message: msg });
    }

    if (
      ![
        APPLICATION_STATUS.SHORTLISTED,
        APPLICATION_STATUS.INTERVIEW_SCHEDULED,
        APPLICATION_STATUS.INTERVIEW_COMPLETED
      ].includes(application.status)
    ) {
      const msg =
        application.status === APPLICATION_STATUS.WITHDRAWN
          ? 'This application was withdrawn'
          : `Cannot schedule interview when application is in "${application.status}" state`;
      return res.status(409).json({ success: false, message: msg });
    }

    // Check slot overlap for student OR company
    const overlapQuery = {
      'result.status': 'scheduled',
      'schedule.startAt': { $lt: endInstant },
      'schedule.endAt': { $gt: startInstant },
      $or: [
        { studentId: application.studentId._id || application.studentId },
        { companyId: company._id }
      ]
    };
    if (rescheduleRoundId) {
      overlapQuery._id = { $ne: rescheduleRoundId };
    }

    const conflictingRound = await InterviewRound.findOne(overlapQuery);
    if (conflictingRound) {
      return res.status(409).json({
        success: false,
        code: 'SLOT_CONFLICT',
        message: 'Selected time slot overlaps with an existing scheduled interview for the student or interviewer.',
        conflict: {
          startAt: conflictingRound.schedule?.startAt,
          endAt: conflictingRound.schedule?.endAt
        }
      });
    }

    const executeBooking = async (session = null) => {
      let interviewRound;
      const isReschedule =
        Boolean(rescheduleRoundId) ||
        application.status === APPLICATION_STATUS.INTERVIEW_SCHEDULED;

      if (rescheduleRoundId) {
        interviewRound = await InterviewRound.findById(rescheduleRoundId).session(session);
        if (!interviewRound) {
          const err = new Error('Interview round not found');
          err.statusCode = 404;
          throw err;
        }
        interviewRound.schedule = {
          startAt: startInstant,
          endAt: endInstant,
          duration: durationMins,
          timezone,
          date: startInstant,
          time: startInstant.toISOString(),
          venue: venue || '',
          meetingLink: meetingLink || '',
          interviewer: interviewer.trim(),
          interviewerEmail: interviewerEmail || '',
          instructions: instructions || ''
        };
        interviewRound.result.interviewer = interviewer.trim();
        interviewRound.notifications.reminderCancelled = false;
        await interviewRound.save(session ? { session } : undefined);
      } else {
        const nextRoundNum =
          Number(roundNumber) || (application.interviewRounds?.length || 0) + 1;
        interviewRound = new InterviewRound({
          applicationId: application._id,
          jobId: application.jobId._id || application.jobId,
          studentId: application.studentId._id || application.studentId,
          companyId: company._id,
          guestSessionId: application.guestSessionId || null,
          roundDetails: {
            roundNumber: nextRoundNum,
            roundName: roundName || `Round ${nextRoundNum}`,
            type,
            duration: durationMins
          },
          schedule: {
            startAt: startInstant,
            endAt: endInstant,
            duration: durationMins,
            timezone,
            date: startInstant,
            time: startInstant.toISOString(),
            venue: venue || '',
            meetingLink: meetingLink || '',
            interviewer: interviewer.trim(),
            interviewerEmail: interviewerEmail || '',
            instructions: instructions || ''
          },
          result: {
            status: 'scheduled',
            interviewer: interviewer.trim(),
            interviewerEmail: interviewerEmail || ''
          }
        });
        await interviewRound.save(session ? { session } : undefined);
        application.interviewRounds.push(interviewRound._id);
        application.currentRound = nextRoundNum;
      }

      const formattedTime = startInstant.toLocaleString('en-IN', {
        timeZone: timezone,
        dateStyle: 'medium',
        timeStyle: 'short'
      });

      await ApplicationWorkflowService.transitionApplication({
        application,
        nextState: APPLICATION_STATUS.INTERVIEW_SCHEDULED,
        actorUser: req.user,
        reason: isReschedule
          ? `Interview rescheduled to ${formattedTime} (${timezone})`
          : `Interview scheduled for ${formattedTime} (${timezone})`,
        studentMessage: isReschedule
          ? `Interview rescheduled to ${formattedTime} (${timezone}) with ${interviewer.trim()}.`
          : `Interview scheduled for ${formattedTime} (${timezone}) with ${interviewer.trim()}.`,
        session
      });

      const studentProfile = await StudentProfile.findById(
        application.studentId._id || application.studentId
      ).session(session);

      if (studentProfile?.userId) {
        await ApplicationWorkflowService.createNotification({
          recipientUserId: studentProfile.userId,
          recipientRole: 'student',
          guestSessionId: application.guestSessionId || null,
          eventKey: `interview-${interviewRound._id}-v${application.version}`,
          type: isReschedule ? 'interview_rescheduled' : 'interview_scheduled',
          title: isReschedule ? 'Interview rescheduled' : 'Interview scheduled',
          message: `Your interview for ${application.jobId?.jobDetails?.title || 'this role'} is set for ${formattedTime} (${timezone}).`,
          applicationId: application._id,
          jobId: application.jobId?._id,
          interviewRoundId: interviewRound._id,
          session
        });
      }

      return interviewRound;
    };

    let savedRound;
    const session = await mongoose.startSession();
    try {
      try {
        await session.withTransaction(async () => {
          savedRound = await executeBooking(session);
        });
      } catch (txErr) {
        // Fallback for standalone MongoDB instances without replica set
        if (
          txErr.message &&
          txErr.message.includes('Transaction numbers are only allowed on a replica set')
        ) {
          savedRound = await executeBooking(null);
        } else {
          throw txErr;
        }
      }
    } catch (err) {
      return res.status(err.statusCode || 500).json({
        success: false,
        message: err.message
      });
    } finally {
      await session.endSession();
    }

    const updatedApplication = await Application.findById(application._id)
      .populate({ path: 'studentId', populate: { path: 'userId', select: 'email' } })
      .populate('interviewRounds');

    return ResponseHandler.created(
      res,
      { interviewRound: savedRound, application: updatedApplication },
      'Interview scheduled successfully'
    );
  });

  static deleteApplication = asyncHandler(async (req, res) => {
    const { applicationId } = req.params;
    const application = await Application.findById(applicationId).populate('jobId');
    if (!application) {
      return ResponseHandler.notFound(res, 'Application not found');
    }
    const company = await Company.findOne({ userId: req.user._id });
    if (!company || application.jobId.companyId.toString() !== company._id.toString()) {
      return ResponseHandler.forbidden(res, 'Unauthorized');
    }
    await Application.findByIdAndDelete(applicationId);
    return ResponseHandler.deleted(res, 'Application deleted successfully');
  });

  // GET /company/dashboard (Priority 04: consistent 'selected' count + unique selected students)
  static getDashboardData = asyncHandler(async (req, res) => {
    const company = await CompanyController.ensureCompanyProfile(
      req.user._id,
      req.user.guestSessionId || null
    );
    const jobs = await Job.find({ companyId: company._id });
    const jobIds = jobs.map((job) => job._id);
    const applications = await Application.find({ jobId: { $in: jobIds } })
      .populate('studentId', 'personalInfo academics')
      .populate('jobId', 'jobDetails');

    const selectedApps = applications.filter(
      (app) => app.status === APPLICATION_STATUS.SELECTED
    );
    const uniqueSelectedStudents = new Set(
      selectedApps.map((app) => (app.studentId?._id || app.studentId).toString())
    ).size;

    const stats = {
      totalJobs: jobs.length,
      activeJobs: jobs.filter((job) => job.status === 'active').length,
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
      selectedApplications: selectedApps.length,
      uniqueSelectedStudents,
      offersExtended: selectedApps.length
    };

    const recentApplications = applications
      .sort((a, b) => new Date(b.appliedAt) - new Date(a.appliedAt))
      .slice(0, 10);

    const jobStats = jobs.map((job) => ({
      jobId: job._id,
      jobTitle: job.jobDetails?.title,
      applications: applications.filter(
        (app) => (app.jobId?._id || app.jobId).toString() === job._id.toString()
      ).length,
      status: job.status
    }));

    return ResponseHandler.success(
      res,
      { stats, recentApplications, jobStats, company },
      'Dashboard data retrieved successfully'
    );
  });
}

module.exports = CompanyController;
