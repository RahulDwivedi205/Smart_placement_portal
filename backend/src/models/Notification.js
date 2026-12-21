const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  recipientUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  recipientRole: {
    type: String,
    enum: ['student', 'company', 'admin'],
    required: true
  },
  guestSessionId: {
    type: String,
    index: true,
    default: null
  },
  eventKey: {
    type: String,
    required: true
  },
  type: {
    type: String,
    enum: [
      'application_submitted',
      'status_changed',
      'interview_scheduled',
      'interview_rescheduled',
      'interview_cancelled',
      'interview_completed',
      'application_withdrawn',
      'eligibility_correction',
      'rule_changed'
    ],
    required: true
  },
  title: {
    type: String,
    required: true
  },
  message: {
    type: String,
    required: true
  },
  applicationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Application'
  },
  jobId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Job'
  },
  interviewRoundId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'InterviewRound'
  },
  read: {
    type: Boolean,
    default: false
  },
  deliveryStatus: {
    type: String,
    enum: ['delivered', 'pending', 'failed', 'cancelled'],
    default: 'delivered'
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  }
});

// Idempotency: a retry with the same eventKey for a recipient never creates another inbox item
notificationSchema.index({ recipientUserId: 1, eventKey: 1 }, { unique: true });

module.exports = mongoose.model('Notification', notificationSchema);
