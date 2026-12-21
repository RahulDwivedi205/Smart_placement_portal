const Application = require('../models/Application');
const InterviewRound = require('../models/InterviewRound');
const Notification = require('../models/Notification');
const {
  APPLICATION_STATUS,
  ALLOWED_TRANSITIONS,
  FINAL_APPLICATION_STATES,
  APPLICATION_STATUS_LABELS
} = require('../config/constants');

function defaultStudentMessage(nextState, reason) {
  switch (nextState) {
    case APPLICATION_STATUS.UNDER_REVIEW:
      return 'A recruiter has started reviewing your application.';
    case APPLICATION_STATUS.SHORTLISTED:
      return 'Congratulations! You have been shortlisted for the next stage.';
    case APPLICATION_STATUS.INTERVIEW_SCHEDULED:
      return 'Your interview slot has been scheduled. Check your timeline for details.';
    case APPLICATION_STATUS.INTERVIEW_COMPLETED:
      return 'Your interview round has been marked completed.';
    case APPLICATION_STATUS.SELECTED:
      return 'Congratulations! You have been selected for this role.';
    case APPLICATION_STATUS.REJECTED:
      return reason
        ? `Your application was not selected: ${reason}`
        : 'Your application was not selected for this drive.';
    case APPLICATION_STATUS.WITHDRAWN:
      return 'You withdrew this application. Any active interview slots and reminders were cancelled.';
    default:
      return `Application status updated to ${APPLICATION_STATUS_LABELS[nextState] || nextState}.`;
  }
}

class ApplicationWorkflowService {
  /**
   * Idempotent notification creation: retries with the same eventKey never duplicate inbox items.
   */
  static async createNotification({
    recipientUserId,
    recipientRole,
    guestSessionId = null,
    eventKey,
    type,
    title,
    message,
    applicationId,
    jobId,
    interviewRoundId,
    session = null
  }) {
    if (!recipientUserId || !eventKey) return null;

    const options = {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true
    };
    if (session) options.session = session;

    return Notification.findOneAndUpdate(
      { recipientUserId, eventKey },
      {
        $setOnInsert: {
          recipientUserId,
          recipientRole,
          guestSessionId,
          eventKey,
          type,
          title,
          message,
          applicationId,
          jobId,
          interviewRoundId,
          read: false,
          deliveryStatus: 'delivered',
          createdAt: new Date()
        }
      },
      options
    );
  }

  /**
   * Central transition service for all 3 roles.
   * Enforces valid state transitions, optimistic concurrency (expectedVersion),
   * and logs actor/time/prev/next/reason in one shared timeline.
   */
  static async transitionApplication({
    application,
    nextState,
    actorUser,
    reason = '',
    studentMessage = '',
    internalNote = '',
    expectedVersion = undefined,
    isOfficerCorrection = false,
    referenceEventId = null,
    session = null
  }) {
    const previousState = application.status;

    // Optimistic concurrency check for stale screens
    if (expectedVersion !== undefined && expectedVersion !== null) {
      if (Number(expectedVersion) !== Number(application.version || 1)) {
        const message =
          previousState === APPLICATION_STATUS.WITHDRAWN
            ? 'This application was withdrawn'
            : 'Application state changed since you opened it. Please reload and try again.';
        const err = new Error(message);
        err.statusCode = 409;
        err.code = 'STALE_VERSION';
        throw err;
      }
    }

    if (isOfficerCorrection) {
      if (actorUser.role !== 'admin') {
        const err = new Error('Only a placement officer can perform a state correction');
        err.statusCode = 403;
        throw err;
      }
      if (!reason || !reason.trim()) {
        const err = new Error('A reason is required for an officer correction');
        err.statusCode = 400;
        throw err;
      }
    } else {
      if (FINAL_APPLICATION_STATES.includes(previousState)) {
        const message =
          previousState === APPLICATION_STATUS.WITHDRAWN
            ? 'This application was withdrawn'
            : `Cannot modify application in final state (${APPLICATION_STATUS_LABELS[previousState]})`;
        const err = new Error(message);
        err.statusCode = 409;
        throw err;
      }

      const allowed = ALLOWED_TRANSITIONS[previousState] || [];
      if (!allowed.includes(nextState)) {
        const err = new Error(
          `Invalid transition from ${APPLICATION_STATUS_LABELS[previousState] || previousState} to ${APPLICATION_STATUS_LABELS[nextState] || nextState}`
        );
        err.statusCode = 400;
        throw err;
      }

      // Require reason when rejecting
      if (nextState === APPLICATION_STATUS.REJECTED && (!reason || !reason.trim())) {
        const err = new Error('Please record a reason when rejecting an application');
        err.statusCode = 400;
        throw err;
      }
    }

    const plainMessage =
      (studentMessage && studentMessage.trim()) ||
      defaultStudentMessage(nextState, reason);

    application.status = nextState;
    application.version = (application.version || 1) + 1;

    if (internalNote && internalNote.trim()) {
      application.internalNotes.push({
        authorId: actorUser._id,
        authorRole: actorUser.role,
        note: internalNote.trim(),
        createdAt: new Date()
      });
    }

    application.timeline.push({
      actorId: actorUser._id,
      actorRole: actorUser.role,
      previousState,
      newState: nextState,
      status: nextState,
      reason: reason ? reason.trim() : '',
      studentMessage: plainMessage,
      isCorrection: Boolean(isOfficerCorrection),
      referenceEventId: referenceEventId || undefined,
      date: new Date(),
      notes: plainMessage
    });

    await application.save(session ? { session } : undefined);

    // If withdrawn or cancelled back to shortlisted, cancel active interview rounds & reminders
    if (
      nextState === APPLICATION_STATUS.WITHDRAWN ||
      (previousState === APPLICATION_STATUS.INTERVIEW_SCHEDULED &&
        nextState === APPLICATION_STATUS.SHORTLISTED)
    ) {
      await InterviewRound.updateMany(
        {
          applicationId: application._id,
          'result.status': { $in: ['scheduled', 'in_progress'] }
        },
        {
          $set: {
            'result.status': 'cancelled',
            'notifications.reminderCancelled': true,
            updatedAt: new Date()
          }
        },
        session ? { session } : undefined
      );

      await Notification.updateMany(
        {
          applicationId: application._id,
          deliveryStatus: 'pending'
        },
        {
          $set: { deliveryStatus: 'cancelled' }
        },
        session ? { session } : undefined
      );
    }

    return application;
  }
}

module.exports = ApplicationWorkflowService;
