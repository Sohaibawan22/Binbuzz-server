/**
 * FCM notification helper
 * Uses Firebase Admin SDK if available, otherwise logs gracefully
 */
async function sendFCMNotification(fcmToken, title, body) {
  if (!fcmToken) return;
  try {
    const admin = require('firebase-admin');
    if (!admin.apps.length) {
      console.warn('⚠️  FCM: firebase-admin not initialized. Skipping push notification.');
      return;
    }
    await admin.messaging().send({
      token: fcmToken,
      notification: { title, body },
      android: { priority: 'high' },
    });
    console.log(`📲 FCM sent to ${fcmToken.substring(0, 20)}...`);
  } catch (err) {
    console.warn('⚠️  FCM send failed (non-fatal):', err.message);
  }
}

module.exports = { sendFCMNotification };
