const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const SkillEvidenceService = require('../src/services/skillEvidenceService');
const EligibilityService = require('../src/services/eligibilityService');

describe('SkillEvidenceService (Priority 05 & AI Feature)', () => {
  it('matches aliases, preserves source page & sentence, and flags negation', () => {
    const resume =
      'Built a NodeJS API for inventory tracking and stored product records in MongoDB. No Docker experience.';
    const result = SkillEvidenceService.extractEvidence(resume, [
      'Node.js',
      'MongoDB',
      'Docker'
    ]);

    assert.equal(result.matchedCount, 2);
    assert.equal(result.totalRequired, 3);
    assert.equal(result.label, '2 of 3');

    const nodeItem = result.items.find((i) => i.skill === 'Node.js');
    assert.equal(nodeItem.status, 'matched');
    assert.equal(nodeItem.sourcePage, 1);
    assert.ok(nodeItem.sentence.includes('NodeJS API'));

    const dockerItem = result.items.find((i) => i.skill === 'Docker');
    assert.equal(dockerItem.status, 'negated');
  });

  it('never matches Java against JavaScript', () => {
    const resume = 'Developed frontend components in JavaScript and TypeScript.';
    const result = SkillEvidenceService.extractEvidence(resume, ['Java', 'JavaScript']);

    assert.equal(result.matchedCount, 1);
    assert.equal(result.label, '1 of 2');
    assert.equal(result.items.find((i) => i.skill === 'Java').status, 'missing');
    assert.equal(result.items.find((i) => i.skill === 'JavaScript').status, 'matched');
  });

  it('returns "No skills specified" when requiredSkills is empty', () => {
    const result = SkillEvidenceService.extractEvidence('Some resume text', []);
    assert.equal(result.label, 'No skills specified');
    assert.equal(result.totalRequired, 0);
    assert.equal(result.score, 0);
  });
});

describe('EligibilityService.evaluateEligibility (Priority 02)', () => {
  const baseJob = {
    status: 'active',
    applicationDeadline: new Date(Date.now() + 86400000),
    eligibility: {
      minimumCGPA: 6.5,
      branches: ['ALL'],
      allowBacklogs: false,
      maxBacklogs: 0,
      batch: [2028]
    }
  };

  it('qualifies at exact CGPA cutoff 6.5', () => {
    const student = {
      personalInfo: { branch: 'CSE', batch: 2028 },
      academics: { cgpa: 6.5, backlogs: 0 }
    };
    const res = EligibilityService.evaluateEligibility(student, baseJob);
    assert.equal(res.eligible, true);
    assert.equal(res.missingFields.length, 0);
  });

  it('rejects 6.4 CGPA and identifies CGPA rule', () => {
    const student = {
      personalInfo: { branch: 'CSE', batch: 2028 },
      academics: { cgpa: 6.4, backlogs: 0 }
    };
    const res = EligibilityService.evaluateEligibility(student, baseJob);
    assert.equal(res.eligible, false);
    assert.ok(res.reasons.some((r) => r.includes('6.5 CGPA')));
  });

  it('prompts "Add graduation year" when batch is missing', () => {
    const student = {
      personalInfo: { branch: 'CSE' },
      academics: { cgpa: 7.5, backlogs: 0 }
    };
    const res = EligibilityService.evaluateEligibility(student, baseJob);
    assert.equal(res.eligible, false);
    assert.ok(res.missingFields.some((m) => m.label === 'Add graduation year'));
  });

  it('rejects expired jobs', () => {
    const expiredJob = {
      ...baseJob,
      applicationDeadline: new Date(Date.now() - 10000)
    };
    const student = {
      personalInfo: { branch: 'CSE', batch: 2028 },
      academics: { cgpa: 8.0, backlogs: 0 }
    };
    const res = EligibilityService.evaluateEligibility(student, expiredJob);
    assert.equal(res.eligible, false);
    assert.equal(res.deadlinePassed, true);
  });
});
