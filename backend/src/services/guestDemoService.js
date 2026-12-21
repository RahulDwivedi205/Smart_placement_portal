const crypto = require('crypto');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const Company = require('../models/Company');
const Job = require('../models/Job');
const Application = require('../models/Application');
const InterviewRound = require('../models/InterviewRound');
const Notification = require('../models/Notification');
const EligibilityCorrectionRequest = require('../models/EligibilityCorrectionRequest');
const jwt = require('jsonwebtoken');

function signToken(userId) {
  return jwt.sign({ userId }, process.env.JWT_SECRET || 'dev-secret-key', {
    expiresIn: '24h'
  });
}

class GuestDemoService {
  static async clearGuestSession(guestSessionId) {
    if (!guestSessionId) return;
    await Promise.all([
      Notification.deleteMany({ guestSessionId }),
      InterviewRound.deleteMany({ guestSessionId }),
      Application.deleteMany({ guestSessionId }),
      EligibilityCorrectionRequest.deleteMany({ guestSessionId }),
      Job.deleteMany({ guestSessionId }),
      Company.deleteMany({ guestSessionId }),
      StudentProfile.deleteMany({ guestSessionId }),
      User.deleteMany({ guestSessionId })
    ]);
  }

  static async seedGuestSession(existingSessionId = null) {
    const guestSessionId =
      existingSessionId || `guest_${crypto.randomBytes(6).toString('hex')}`;

    if (existingSessionId) {
      await this.clearGuestSession(guestSessionId);
    }

    const shortTag = guestSessionId.slice(-6).toUpperCase();

    const [studentUser, companyUser, adminUser] = await Promise.all([
      User.create({
        email: `student.${guestSessionId}@demo.campusconnect.local`,
        password: 'DemoPassword123!',
        role: 'student',
        guestSessionId
      }),
      User.create({
        email: `recruiter.${guestSessionId}@demo.campusconnect.local`,
        password: 'DemoPassword123!',
        role: 'company',
        guestSessionId
      }),
      User.create({
        email: `officer.${guestSessionId}@demo.campusconnect.local`,
        password: 'DemoPassword123!',
        role: 'admin',
        guestSessionId
      })
    ]);

    const sampleResumeText =
      'Built a Node.js API for inventory tracking and stored product records in MongoDB. No Docker experience.';

    const studentProfile = await StudentProfile.create({
      userId: studentUser._id,
      guestSessionId,
      personalInfo: {
        firstName: 'Aarav',
        lastName: 'Sharma',
        phone: '9876543210',
        rollNumber: `CS28-${shortTag}`,
        branch: 'CSE',
        batch: 2028,
        currentSemester: 6
      },
      academics: {
        cgpa: 6.5,
        tenthMarks: 86,
        twelfthMarks: 84,
        backlogs: 0,
        achievements: ['Campus Hackathon Finalist']
      },
      skills: {
        technical: ['Node.js', 'MongoDB'],
        programming: ['JavaScript'],
        frameworks: ['Express'],
        databases: ['MongoDB'],
        tools: ['Git']
      },
      resume: {
        filename: 'aarav-sharma-sample-resume.txt',
        text: sampleResumeText,
        version: 1,
        isSelfReported: false,
        uploadedAt: new Date()
      },
      placementReadinessScore: 76
    });

    const company = await Company.create({
      userId: companyUser._id,
      guestSessionId,
      companyInfo: {
        name: 'Acme Cloud Systems',
        industry: 'Cloud & Backend Infrastructure',
        size: 'medium',
        website: 'https://acme-cloud.example.com',
        description: 'Fictional demo employer for the CampusConnect Pro sample drive.'
      },
      hrDetails: {
        name: 'Priya Nair',
        designation: 'Campus Recruiter',
        phone: '9123456780'
      },
      isVerified: true,
      verifiedAt: new Date(),
      verifiedBy: adminUser._id
    });

    const deadline = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    const job = await Job.create({
      companyId: company._id,
      guestSessionId,
      jobDetails: {
        title: 'Backend Developer Intern',
        description:
          'Work with our platform team to build REST APIs, design MongoDB schemas, and containerize services.',
        type: 'internship',
        location: 'Bengaluru',
        workMode: 'hybrid',
        duration: '6 months'
      },
      package: {
        ctc: 300000,
        stipend: 25000,
        currency: 'INR'
      },
      eligibility: {
        branches: ['ALL'],
        minimumCGPA: 6.5,
        allowBacklogs: false,
        maxBacklogs: 0,
        batch: [2028],
        requiredSkills: ['Node.js', 'MongoDB', 'Docker']
      },
      applicationDeadline: deadline,
      deadlineTimezone: 'Asia/Kolkata',
      interviewProcess: [
        {
          round: 'Technical Interview',
          type: 'technical',
          description: 'Backend API & database discussion',
          duration: 45
        }
      ],
      status: 'active',
      ruleVersion: 1
    });

    return {
      guestSessionId,
      roles: {
        student: {
          token: signToken(studentUser._id),
          user: { id: studentUser._id, email: studentUser.email, role: 'student', guestSessionId },
          profileId: studentProfile._id,
          label: 'Aarav Sharma (Student · 6.5 CGPA · 2028 CSE)'
        },
        company: {
          token: signToken(companyUser._id),
          user: { id: companyUser._id, email: companyUser.email, role: 'company', guestSessionId },
          companyId: company._id,
          label: 'Priya Nair (Recruiter · Acme Cloud Systems)'
        },
        admin: {
          token: signToken(adminUser._id),
          user: { id: adminUser._id, email: adminUser.email, role: 'admin', guestSessionId },
          label: 'Placement Officer (Campus Drive Admin)'
        }
      },
      sampleJobId: job._id
    };
  }
}

module.exports = GuestDemoService;
