const StudentProfile = require('../models/StudentProfile');
const Job = require('../models/Job');

class EligibilityService {
  /**
   * Single source of truth for evaluating whether a student meets a job's rules.
   * Used by eligible-jobs listing, browse-jobs, and job application submission.
   */
  static evaluateEligibility(student, job, now = new Date()) {
    const missingFields = [];
    const ruleOutcomes = [];
    const reasons = [];

    if (!job) {
      return {
        eligible: false,
        deadlinePassed: true,
        missingFields: [],
        ruleOutcomes: [],
        reasons: ['Job not found']
      };
    }

    const deadline = job.applicationDeadline ? new Date(job.applicationDeadline) : null;
    const deadlinePassed = !deadline || deadline < now;
    const isActive = job.status === 'active';

    if (!isActive) {
      reasons.push(`Job is currently ${job.status}`);
    }
    if (deadlinePassed) {
      reasons.push('Application deadline has passed');
    }

    if (!student) {
      missingFields.push(
        { field: 'personalInfo.batch', label: 'Add graduation year' },
        { field: 'personalInfo.branch', label: 'Add branch' },
        { field: 'academics.cgpa', label: 'Add CGPA' }
      );
      return {
        eligible: false,
        deadlinePassed,
        missingFields,
        ruleOutcomes: [],
        reasons: [...reasons, 'Student profile is incomplete']
      };
    }

    const batch = student.personalInfo?.batch;
    const branch = student.personalInfo?.branch;
    const cgpa = student.academics?.cgpa;
    const backlogs = student.academics?.backlogs ?? 0;

    if (batch === undefined || batch === null || batch === '') {
      missingFields.push({ field: 'personalInfo.batch', label: 'Add graduation year' });
    }
    if (!branch) {
      missingFields.push({ field: 'personalInfo.branch', label: 'Add branch' });
    }
    if (cgpa === undefined || cgpa === null || Number.isNaN(Number(cgpa))) {
      missingFields.push({ field: 'academics.cgpa', label: 'Add CGPA' });
    }

    // 1. CGPA rule (equality at cutoff qualifies: 6.5 >= 6.5)
    const requiredCGPA = Number(job.eligibility?.minimumCGPA ?? 0);
    const cgpaNum = Number(cgpa);
    const cgpaPassed = !Number.isNaN(cgpaNum) && cgpaNum >= requiredCGPA;
    ruleOutcomes.push({
      rule: 'cgpa',
      label: `Minimum CGPA ${requiredCGPA}`,
      passed: cgpaPassed,
      actual: Number.isNaN(cgpaNum) ? 'Missing' : cgpaNum,
      required: requiredCGPA,
      message: cgpaPassed
        ? `Meets ${requiredCGPA} CGPA requirement (${cgpaNum})`
        : `Requires at least ${requiredCGPA} CGPA (your profile: ${Number.isNaN(cgpaNum) ? 'missing' : cgpaNum})`
    });
    if (!cgpaPassed) {
      reasons.push(`Requires minimum ${requiredCGPA} CGPA`);
    }

    // 2. Branch rule
    const allowedBranches = job.eligibility?.branches || [];
    const branchPassed =
      allowedBranches.length === 0 ||
      allowedBranches.includes('ALL') ||
      (Boolean(branch) && allowedBranches.includes(branch));
    ruleOutcomes.push({
      rule: 'branch',
      label: `Branches: ${allowedBranches.includes('ALL') ? 'All branches' : allowedBranches.join(', ')}`,
      passed: branchPassed,
      actual: branch || 'Missing',
      required: allowedBranches,
      message: branchPassed
        ? `Branch ${branch || 'Any'} is eligible`
        : `Allowed branches: ${allowedBranches.join(', ')} (yours: ${branch || 'missing'})`
    });
    if (!branchPassed) {
      reasons.push(`Branch ${branch || 'missing'} is not in allowed branches`);
    }

    // 3. Batch rule
    const allowedBatches = (job.eligibility?.batch || []).map(Number);
    const batchNum = Number(batch);
    const batchPassed =
      allowedBatches.length === 0 ||
      (!Number.isNaN(batchNum) && allowedBatches.includes(batchNum));
    ruleOutcomes.push({
      rule: 'batch',
      label: `Batch: ${allowedBatches.join(', ')}`,
      passed: batchPassed,
      actual: Number.isNaN(batchNum) ? 'Missing' : batchNum,
      required: allowedBatches,
      message: batchPassed
        ? `Graduation year ${batchNum} is eligible`
        : `Requires batch ${allowedBatches.join(', ')} (yours: ${Number.isNaN(batchNum) ? 'missing' : batchNum})`
    });
    if (!batchPassed) {
      reasons.push(`Requires graduation year ${allowedBatches.join(', ')}`);
    }

    // 4. Backlogs rule
    const allowBacklogs = Boolean(job.eligibility?.allowBacklogs);
    const maxBacklogs = allowBacklogs ? Number(job.eligibility?.maxBacklogs ?? 0) : 0;
    const backlogNum = Number(backlogs ?? 0);
    const backlogPassed = allowBacklogs ? backlogNum <= maxBacklogs : backlogNum === 0;
    ruleOutcomes.push({
      rule: 'backlogs',
      label: allowBacklogs ? `Max backlogs: ${maxBacklogs}` : 'Zero backlogs allowed',
      passed: backlogPassed,
      actual: backlogNum,
      required: maxBacklogs,
      message: backlogPassed
        ? `Backlogs (${backlogNum}) within limit (${maxBacklogs})`
        : `Allows at most ${maxBacklogs} backlogs (yours: ${backlogNum})`
    });
    if (!backlogPassed) {
      reasons.push(`Exceeds maximum allowed backlogs (${maxBacklogs})`);
    }

    const eligible =
      isActive &&
      !deadlinePassed &&
      missingFields.length === 0 &&
      cgpaPassed &&
      branchPassed &&
      batchPassed &&
      backlogPassed;

    return {
      eligible,
      deadlinePassed,
      missingFields,
      ruleOutcomes,
      reasons
    };
  }

  // Backward-compatible boolean helper
  static isEligible(student, job, now = new Date()) {
    return this.evaluateEligibility(student, job, now).eligible;
  }

  static calculateEligibilityScore(student, job) {
    const evalResult = this.evaluateEligibility(student, job);
    if (!evalResult.eligible) return 0;

    let score = 0;
    const studentCGPA = student.academics?.cgpa || 0;
    const requiredCGPA = job.eligibility?.minimumCGPA || 0;
    if (studentCGPA >= requiredCGPA) {
      score += Math.min(40, (studentCGPA / 10) * 40);
    }
    score += 60; // Passed branch, batch, and backlog rules
    return Math.round(score);
  }

  /**
   * Returns ONLY eligible active jobs (never pads with ineligible jobs when zero match).
   */
  static async getEligibleJobs(studentUserId, options = {}) {
    const student = await StudentProfile.findOne({ userId: studentUserId });
    const guestFilter = options.guestSessionId
      ? { guestSessionId: options.guestSessionId }
      : { guestSessionId: null };

    const activeJobs = await Job.find({
      ...guestFilter,
      status: 'active',
      applicationDeadline: { $gte: new Date() }
    }).populate('companyId');

    if (!student) {
      return [];
    }

    const eligibleJobs = [];
    for (const job of activeJobs) {
      const evaluation = this.evaluateEligibility(student, job);
      if (evaluation.eligible) {
        eligibleJobs.push({
          ...job.toObject(),
          eligibilityScore: this.calculateEligibilityScore(student, job),
          eligibilityEvaluation: evaluation
        });
      }
    }

    return eligibleJobs.sort((a, b) => b.eligibilityScore - a.eligibilityScore);
  }

  /**
   * Separate browse option: returns all active jobs with explicit rule outcomes and missing fields.
   */
  static async getBrowseJobs(studentUserId, options = {}) {
    const student = await StudentProfile.findOne({ userId: studentUserId });
    const guestFilter = options.guestSessionId
      ? { guestSessionId: options.guestSessionId }
      : { guestSessionId: null };

    const activeJobs = await Job.find({
      ...guestFilter,
      status: 'active'
    })
      .populate('companyId')
      .sort({ postedAt: -1 });

    return activeJobs.map((job) => {
      const evaluation = this.evaluateEligibility(student, job);
      return {
        ...job.toObject(),
        eligibilityScore: evaluation.eligible ? this.calculateEligibilityScore(student, job) : 0,
        eligibilityEvaluation: evaluation
      };
    });
  }

  // Get eligible students for a job
  static async getEligibleStudents(jobId) {
    const job = await Job.findById(jobId);
    if (!job) {
      throw new Error('Job not found');
    }

    const guestFilter = job.guestSessionId
      ? { guestSessionId: job.guestSessionId }
      : { guestSessionId: null };

    const students = await StudentProfile.find(guestFilter).populate('userId', 'email');
    const eligibleStudents = [];

    for (const student of students) {
      const evaluation = this.evaluateEligibility(student, job);
      if (evaluation.eligible) {
        eligibleStudents.push({
          ...student.toObject(),
          eligibilityScore: this.calculateEligibilityScore(student, job),
          eligibilityEvaluation: evaluation
        });
      }
    }

    return eligibleStudents.sort((a, b) => b.eligibilityScore - a.eligibilityScore);
  }
}

module.exports = EligibilityService;
