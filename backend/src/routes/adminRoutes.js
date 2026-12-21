const express = require('express');
const router = express.Router();
const AdminController = require('../controllers/adminController');
const authMiddleware = require('../middlewares/authMiddleware');
const { roleMiddleware } = require('../middlewares/roleMiddleware');

router.use(authMiddleware);
router.use(roleMiddleware('admin'));

router.get('/dashboard', AdminController.getDashboardData);
router.get('/applications', AdminController.getApplications);
router.get('/export', AdminController.exportApplications);
router.post('/applications/:applicationId/correct', AdminController.correctApplicationState);
router.get('/students', AdminController.getStudents);
router.get('/companies', AdminController.getCompanies);
router.put('/companies/:companyId/status', AdminController.updateCompanyStatus);
router.get('/jobs', AdminController.getJobs);
router.get('/eligibility-corrections', AdminController.getEligibilityCorrections);
router.put('/eligibility-corrections/:id', AdminController.reviewEligibilityCorrection);
router.get('/analytics', AdminController.getPlacementAnalytics);

module.exports = router;
