const express = require('express');
const router = express.Router();
const Application = require('../models/Application');
const InterviewRound = require('../models/InterviewRound');
const Company = require('../models/Company');
const StudentProfile = require('../models/StudentProfile');
const authMiddleware = require('../middlewares/authMiddleware');
const ApplicationWorkflowService = require('../services/applicationWorkflowService');
const { APPLICATION_STATUS } = require('../config/constants');

// Get application by ID (ownership checked for all 3 roles)
router.get('/:applicationId', authMiddleware, async (req, res) => {
  try {
    let query = Application.findById(req.params.applicationId)
      .populate('studentId')
      .populate('jobId')
      .populate('companyId')
      .populate('interviewRounds');

    if (req.user.role !== 'company') {
      query = query.select('-internalNotes');
    }

    const application = await query;
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }

    const isStudent =
      req.user.role === 'student' &&
      application.studentId?.userId?.toString() === req.user._id.toString();

    let isCompany = false;
    if (req.user.role === 'company') {
      const company = await Company.findOne({ userId: req.user._id });
      isCompany =
        company &&
        (application.companyId?._id || application.companyId).toString() === company._id.toString();
    }

    const isAdmin =
      req.user.role === 'admin' &&
      (application.guestSessionId || null) === (req.user.guestSessionId || null);

    if (!isStudent && !isCompany && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    res.json({ success: true, data: application });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Update interview round result/status (mark completed, etc.)
router.put('/interviews/:interviewId/status', authMiddleware, async (req, res) => {
  try {
    const { status, feedback, score, qualified, reason } = req.body || {};

    if (req.user.role !== 'company') {
      return res.status(403).json({ success: false, message: 'Only recruiters can update interview rounds' });
    }

    const company = await Company.findOne({ userId: req.user._id });
    if (!company) {
      return res.status(404).json({ success: false, message: 'Company profile not found' });
    }

    const interview = await InterviewRound.findById(req.params.interviewId);
    if (!interview) {
      return res.status(404).json({ success: false, message: 'Interview not found' });
    }

    if (interview.companyId.toString() !== company._id.toString()) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    const mappedRoundStatus =
      status === 'passed' || status === 'failed' || status === 'completed'
        ? 'completed'
        : status || 'completed';

    interview.result.status = mappedRoundStatus;
    if (feedback !== undefined) interview.result.feedback = feedback;
    if (score !== undefined) interview.result.score = score;
    if (qualified !== undefined) interview.result.qualified = Boolean(qualified);
    else if (status === 'passed') interview.result.qualified = true;
    else if (status === 'failed') interview.result.qualified = false;

    await interview.save();

    const application = await Application.findById(interview.applicationId).populate('jobId');
    if (application) {
      let nextState = APPLICATION_STATUS.INTERVIEW_COMPLETED;
      if (status === 'failed') {
        nextState = APPLICATION_STATUS.REJECTED;
      }

      if (application.status === APPLICATION_STATUS.INTERVIEW_SCHEDULED) {
        await ApplicationWorkflowService.transitionApplication({
          application,
          nextState,
          actorUser: req.user,
          reason:
            reason ||
            (nextState === APPLICATION_STATUS.REJECTED
              ? feedback || 'Did not clear interview round'
              : `Completed ${interview.roundDetails?.roundName || 'interview round'}`)
        });

        const studentProfile = await StudentProfile.findById(application.studentId);
        if (studentProfile?.userId) {
          await ApplicationWorkflowService.createNotification({
            recipientUserId: studentProfile.userId,
            recipientRole: 'student',
            guestSessionId: application.guestSessionId || null,
            eventKey: `interview-result-${interview._id}-v${application.version}`,
            type: 'interview_completed',
            title: 'Interview round updated',
            message: `Your ${interview.roundDetails?.roundName || 'interview'} for ${application.jobId?.jobDetails?.title || 'this role'} is marked ${nextState.replace(/_/g, ' ')}.`,
            applicationId: application._id,
            jobId: application.jobId?._id,
            interviewRoundId: interview._id
          });
        }
      }
    }

    res.json({ success: true, data: interview });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

module.exports = router;
