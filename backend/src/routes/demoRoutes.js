const express = require('express');
const router = express.Router();
const GuestDemoService = require('../services/guestDemoService');
const asyncHandler = require('../utils/asyncHandler');
const ResponseHandler = require('../utils/responseHandler');

// POST /demo/session - start an isolated guest session with linked student, recruiter, and officer views
router.post(
  '/session',
  asyncHandler(async (req, res) => {
    const session = await GuestDemoService.seedGuestSession();
    return ResponseHandler.created(res, session, 'Isolated guest demo session created');
  })
);

// POST /demo/reset - reset the current guest session back to the initial sample drive
router.post(
  '/reset',
  asyncHandler(async (req, res) => {
    const { guestSessionId } = req.body || {};
    if (!guestSessionId || !String(guestSessionId).startsWith('guest_')) {
      return ResponseHandler.badRequest(res, 'Valid guestSessionId is required to reset demo');
    }
    const session = await GuestDemoService.seedGuestSession(guestSessionId);
    return ResponseHandler.success(res, session, 'Guest demo session reset to sample state');
  })
);

module.exports = router;
