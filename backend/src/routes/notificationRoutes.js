const express = require('express');
const router = express.Router();
const Notification = require('../models/Notification');
const authMiddleware = require('../middlewares/authMiddleware');
const ResponseHandler = require('../utils/responseHandler');
const asyncHandler = require('../utils/asyncHandler');

router.use(authMiddleware);

// GET /notifications - cursor-paginated inbox for the authenticated requester only
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const query = {
      recipientUserId: req.user._id,
      deliveryStatus: { $ne: 'cancelled' }
    };

    if (req.query.cursor) {
      query.createdAt = { $lt: new Date(req.query.cursor) };
    }

    const items = await Notification.find(query)
      .sort({ createdAt: -1 })
      .limit(limit + 1);

    const hasMore = items.length > limit;
    const notifications = hasMore ? items.slice(0, limit) : items;
    const nextCursor = hasMore
      ? notifications[notifications.length - 1].createdAt.toISOString()
      : null;

    const unreadCount = await Notification.countDocuments({
      recipientUserId: req.user._id,
      read: false,
      deliveryStatus: { $ne: 'cancelled' }
    });

    return ResponseHandler.success(
      res,
      { notifications, nextCursor, unreadCount },
      'Notifications retrieved successfully'
    );
  })
);

router.put(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipientUserId: req.user._id },
      { read: true },
      { new: true }
    );
    if (!notification) {
      return ResponseHandler.notFound(res, 'Notification not found');
    }
    return ResponseHandler.success(res, notification, 'Notification marked as read');
  })
);

router.put(
  '/read-all',
  asyncHandler(async (req, res) => {
    await Notification.updateMany(
      { recipientUserId: req.user._id, read: false },
      { read: true }
    );
    return ResponseHandler.success(res, null, 'All notifications marked as read');
  })
);

module.exports = router;
