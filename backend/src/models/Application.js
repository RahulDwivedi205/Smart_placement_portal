const mongoose = require('mongoose');

const applicationSchema = new mongoose.Schema({
  receiptId: {
    type: String,
    unique: true,
    sparse: true
  },
  studentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'StudentProfile',
    required: true
  },
  jobId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Job',
    required: true
  },
  companyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Company',
    required: true
  },
  guestSessionId: {
    type: String,
    index: true,
    default: null
  },
  version: {
    type: Number,
    default: 1
  },
  applicationData: {
    coverLetter: String,
    additionalDocuments: [{
      filename: String,
      path: String,
      type: String
    }],
    answers: [{
      question: String,
      answer: String
    }]
  },
  ruleSnapshot: {
    ruleVersion: { type: Number, default: 1 },
    minimumCGPA: Number,
    branches: [String],
    allowBacklogs: Boolean,
    maxBacklogs: Number,
    batch: [Number],
    requiredSkills: [String],
    applicationDeadline: Date,
    capturedAt: Date
  },
  resumeSnapshot: {
    version: { type: Number, default: 1 },
    filename: String,
    text: String,
    isSelfReported: { type: Boolean, default: false },
    capturedAt: Date
  },
  skillEvidence: [{
    skill: String,
    status: {
      type: String,
      enum: ['matched', 'negated', 'missing', 'confirmed', 'skipped'],
      default: 'missing'
    },
    sourcePage: Number,
    sentence: String,
    aliasUsed: String,
    studentNote: String
  }],
  skillEvidenceSummary: {
    matchedCount: { type: Number, default: 0 },
    totalRequired: { type: Number, default: 0 },
    label: { type: String, default: 'No skills specified' }
  },
  eligibilityScore: {
    type: Number,
    min: 0,
    max: 100
  },
  skillMatchScore: {
    type: Number,
    min: 0,
    max: 100
  },
  overallScore: {
    type: Number,
    min: 0,
    max: 100
  },
  status: {
    type: String,
    enum: [
      'applied',
      'under_review',
      'shortlisted',
      'interview_scheduled',
      'interview_completed',
      'selected',
      'rejected',
      'withdrawn'
    ],
    default: 'applied'
  },
  currentRound: {
    type: Number,
    default: 0
  },
  interviewRounds: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'InterviewRound'
  }],
  feedback: [{
    round: Number,
    interviewer: String,
    comments: String,
    rating: { type: Number, min: 1, max: 5 },
    date: { type: Date, default: Date.now }
  }],
  internalNotes: [{
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    authorRole: String,
    note: String,
    createdAt: { type: Date, default: Date.now }
  }],
  timeline: [{
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorRole: String,
    previousState: String,
    newState: String,
    status: String,
    reason: String,
    studentMessage: String,
    isCorrection: { type: Boolean, default: false },
    referenceEventId: mongoose.Schema.Types.ObjectId,
    date: { type: Date, default: Date.now },
    notes: String
  }],
  appliedAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Compound indexes for efficient queries
applicationSchema.index({ studentId: 1, jobId: 1 }, { unique: true });
applicationSchema.index({ jobId: 1, status: 1 });
applicationSchema.index({ companyId: 1, status: 1 });
applicationSchema.index({ overallScore: -1 });
applicationSchema.index({ appliedAt: -1 });

applicationSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  if (!this.receiptId) {
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = Math.random().toString(36).substring(2, 8).toUpperCase();
    this.receiptId = `APP-${datePart}-${randPart}`;
  }
  next();
});

module.exports = mongoose.model('Application', applicationSchema);
