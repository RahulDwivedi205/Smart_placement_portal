const StudentProfile = require('../models/StudentProfile');
const Company = require('../models/Company');
const Job = require('../models/Job');
const Application = require('../models/Application');
const EligibilityCorrectionRequest = require('../models/EligibilityCorrectionRequest');
const ApplicationWorkflowService = require('../services/applicationWorkflowService');
const ResponseHandler = require('../utils/responseHandler');
const asyncHandler = require('../utils/asyncHandler');
const { APPLICATION_STATUS } = require('../config/constants');

class AdminController {
  // GET /admin/dashboard (Priority 04: consistent 'selected' count everywhere + denominators + filters)
  static getDashboardData = asyncHandler(async (req, res) => {
    const guestSessionId = req.user.guestSessionId || null;
    const guestFilter = guestSessionId ? { guestSessionId } : { guestSessionId: null };
    const { jobId, batch, stage } = req.query;

    const totalStudentsQuery = { ...guestFilter };
    if (batch) {
      totalStudentsQuery['personalInfo.batch'] = Number(batch);
    }

    const totalStudents = await StudentProfile.countDocuments(totalStudentsQuery);
    const totalCompanies = await Company.countDocuments(guestFilter);
    const totalJobs = await Job.countDocuments(guestFilter);

    const appQuery = { ...guestFilter };
    if (jobId) appQuery.jobId = jobId;
    if (stage && stage !== 'all') appQuery.status = stage;

    let applications = await Application.find(appQuery)
      .select('-internalNotes')
      .populate('studentId', 'personalInfo academics')
      .populate('jobId', 'jobDetails ruleVersion ruleChangeFlagged')
      .populate('companyId', 'companyInfo')
      .sort({ appliedAt: -1 });

    if (batch) {
      applications = applications.filter(
        (app) => Number(app.studentId?.personalInfo?.batch) === Number(batch)
      );
    }

    const totalApplications = applications.length;
    const selectedApps = applications.filter(
      (app) => app.status === APPLICATION_STATUS.SELECTED
    );
    const selectedApplications = selectedApps.length;
    const uniqueSelectedStudents = new Set(
      selectedApps.map((app) => (app.studentId?._id || app.studentId).toString())
    ).size;

    const interviewsScheduled = applications.filter(
      (app) => app.status === APPLICATION_STATUS.INTERVIEW_SCHEDULED
    ).length;

    const placementPercentage =
      totalStudents > 0
        ? Number(((uniqueSelectedStudents / totalStudents) * 100).toFixed(2))
        : 0;

    // Branch-wise stats using StudentProfile._id
    const allStudents = await StudentProfile.find(totalStudentsQuery);
    const selectedStudentIdSet = new Set(
      selectedApps.map((app) => (app.studentId?._id || app.studentId).toString())
    );
    const branchMap = {};
    for (const st of allStudents) {
      const br = st.personalInfo?.branch || 'OTHER';
      if (!branchMap[br]) branchMap[br] = { branch: br, total: 0, placed: 0 };
      branchMap[br].total += 1;
      if (selectedStudentIdSet.has(st._id.toString())) {
        branchMap[br].placed += 1;
      }
    }
    const branchStats = Object.values(branchMap).map((b) => ({
      ...b,
      percentage: b.total > 0 ? Number(((b.placed / b.total) * 100).toFixed(1)) : 0
    }));

    const flaggedJobs = await Job.find({ ...guestFilter, ruleChangeFlagged: true })
      .populate('companyId', 'companyInfo.name');

    const pendingCorrections = await EligibilityCorrectionRequest.countDocuments({
      ...guestFilter,
      status: 'pending'
    });

    return ResponseHandler.success(
      res,
      {
        overview: {
          totalStudents,
          totalCompanies,
          totalJobs,
          totalApplications,
          selectedApplications,
          uniqueSelectedStudents,
          placedStudents: uniqueSelectedStudents,
          interviewsScheduled,
          placementPercentage,
          pendingCorrections
        },
        branchStats,
        flaggedJobs,
        recentApplications: applications.slice(0, 10)
      },
      'Admin dashboard retrieved successfully'
    );
  });

  // GET /admin/applications - drill-down list (excludes private internalNotes)
  static getApplications = asyncHandler(async (req, res) => {
    const guestSessionId = req.user.guestSessionId || null;
    const guestFilter = guestSessionId ? { guestSessionId } : { guestSessionId: null };
    const { jobId, batch, stage } = req.query;

    const query = { ...guestFilter };
    if (jobId) query.jobId = jobId;
    if (stage && stage !== 'all') query.status = stage;

    let applications = await Application.find(query)
      .select('-internalNotes')
      .populate('studentId', 'personalInfo academics')
      .populate('jobId', 'jobDetails ruleVersion ruleChangeFlagged')
      .populate('companyId', 'companyInfo')
      .populate('interviewRounds')
      .sort({ appliedAt: -1 });

    if (batch) {
      applications = applications.filter(
        (app) => Number(app.studentId?.personalInfo?.batch) === Number(batch)
      );
    }

    return ResponseHandler.success(res, applications, 'Applications retrieved successfully');
  });

  // GET /admin/export - export only needed fields (CSV or JSON)
  static exportApplications = asyncHandler(async (req, res) => {
    const guestSessionId = req.user.guestSessionId || null;
    const guestFilter = guestSessionId ? { guestSessionId } : { guestSessionId: null };
    const { jobId, stage, format = 'csv' } = req.query;

    const query = { ...guestFilter };
    if (jobId) query.jobId = jobId;
    if (stage && stage !== 'all') query.status = stage;

    const applications = await Application.find(query)
      .select('-internalNotes')
      .populate('studentId', 'personalInfo academics')
      .populate('jobId', 'jobDetails')
      .populate('companyId', 'companyInfo')
      .sort({ appliedAt: -1 });

    const rows = applications.map((app) => ({
      receiptId: app.receiptId || '',
      studentName: `${app.studentId?.personalInfo?.firstName || ''} ${app.studentId?.personalInfo?.lastName || ''}`.trim(),
      rollNumber: app.studentId?.personalInfo?.rollNumber || '',
      branch: app.studentId?.personalInfo?.branch || '',
      batch: app.studentId?.personalInfo?.batch || '',
      cgpa: app.studentId?.academics?.cgpa ?? '',
      companyName: app.companyId?.companyInfo?.name || '',
      jobTitle: app.jobId?.jobDetails?.title || '',
      status: app.status,
      appliedAt: app.appliedAt ? new Date(app.appliedAt).toISOString() : ''
    }));

    if (format === 'json') {
      return ResponseHandler.success(res, rows, 'Export generated');
    }

    const headers = [
      'receiptId',
      'studentName',
      'rollNumber',
      'branch',
      'batch',
      'cgpa',
      'companyName',
      'jobTitle',
      'status',
      'appliedAt'
    ];
    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const csvLines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => escapeCsv(r[h])).join(','))
    ];

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="placement-drive-export.csv"');
    return res.send(csvLines.join('\n'));
  });

  // POST /admin/applications/:applicationId/correct - officer correction with reason & reference
  static correctApplicationState = asyncHandler(async (req, res) => {
    const { applicationId } = req.params;
    const { nextState, reason, referenceEventId } = req.body || {};

    const application = await Application.findById(applicationId)
      .populate('studentId')
      .populate('jobId');

    if (!application) {
      return ResponseHandler.notFound(res, 'Application not found');
    }

    try {
      await ApplicationWorkflowService.transitionApplication({
        application,
        nextState,
        actorUser: req.user,
        reason,
        isOfficerCorrection: true,
        referenceEventId
      });
    } catch (err) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message
      });
    }

    return ResponseHandler.success(res, application, 'Application state corrected by placement officer');
  });

  static getStudents = asyncHandler(async (req, res) => {
    const guestSessionId = req.user.guestSessionId || null;
    const guestFilter = guestSessionId ? { guestSessionId } : { guestSessionId: null };
    const students = await StudentProfile.find(guestFilter)
      .populate('userId', 'email isActive')
      .sort({ createdAt: -1 });
    return ResponseHandler.success(res, students, 'Students retrieved successfully');
  });

  static getCompanies = asyncHandler(async (req, res) => {
    const guestSessionId = req.user.guestSessionId || null;
    const guestFilter = guestSessionId ? { guestSessionId } : { guestSessionId: null };
    const companies = await Company.find(guestFilter)
      .populate('userId', 'email isActive')
      .sort({ createdAt: -1 });
    return ResponseHandler.success(res, companies, 'Companies retrieved successfully');
  });

  static updateCompanyStatus = asyncHandler(async (req, res) => {
    const { companyId } = req.params;
    const { isVerified } = req.body;

    const company = await Company.findByIdAndUpdate(
      companyId,
      {
        isVerified: Boolean(isVerified),
        verifiedAt: isVerified ? new Date() : null,
        verifiedBy: isVerified ? req.user._id : null
      },
      { new: true }
    );

    if (!company) {
      return ResponseHandler.notFound(res, 'Company not found');
    }

    return ResponseHandler.success(
      res,
      company,
      `Company ${isVerified ? 'verified' : 'unverified'} successfully`
    );
  });

  static getJobs = asyncHandler(async (req, res) => {
    const guestSessionId = req.user.guestSessionId || null;
    const guestFilter = guestSessionId ? { guestSessionId } : { guestSessionId: null };
    const jobs = await Job.find(guestFilter)
      .populate('companyId', 'companyInfo.name isVerified')
      .sort({ createdAt: -1 });
    return ResponseHandler.success(res, jobs, 'Jobs retrieved successfully');
  });

  static getEligibilityCorrections = asyncHandler(async (req, res) => {
    const guestSessionId = req.user.guestSessionId || null;
    const guestFilter = guestSessionId ? { guestSessionId } : { guestSessionId: null };
    const requests = await EligibilityCorrectionRequest.find(guestFilter)
      .populate('studentId', 'personalInfo academics')
      .populate('jobId', 'jobDetails')
      .sort({ createdAt: -1 });
    return ResponseHandler.success(res, requests, 'Correction requests retrieved');
  });

  static reviewEligibilityCorrection = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status, reviewNote } = req.body || {};
    if (!['approved', 'rejected'].includes(status)) {
      return ResponseHandler.badRequest(res, 'Status must be approved or rejected');
    }

    const request = await EligibilityCorrectionRequest.findById(id);
    if (!request) {
      return ResponseHandler.notFound(res, 'Correction request not found');
    }

    request.status = status;
    request.reviewNote = reviewNote || '';
    request.reviewedBy = req.user._id;
    request.reviewedAt = new Date();
    await request.save();

    if (status === 'approved' && request.requestedValue) {
      const student = await StudentProfile.findById(request.studentId);
      if (student) {
        if (request.field === 'cgpa' || request.field === 'academics.cgpa') {
          student.academics.cgpa = Number(request.requestedValue);
        } else if (request.field === 'backlogs' || request.field === 'academics.backlogs') {
          student.academics.backlogs = Number(request.requestedValue);
        } else if (request.field === 'batch' || request.field === 'personalInfo.batch') {
          student.personalInfo.batch = Number(request.requestedValue);
        }
        await student.save();
      }
    }

    return ResponseHandler.success(res, request, `Correction request ${status}`);
  });

  static getPlacementAnalytics = asyncHandler(async (req, res) => {
    return AdminController.getDashboardData(req, res);
  });
}

module.exports = AdminController;
