/**
 * Smart Electric IoT Builder — Optional Future Backend Scaffold
 * The active web app uses Firebase Authentication and Cloud Firestore only (no billing/Blaze required).
 * Keep this scaffold only if you later deploy a separate backend or Node/Cloud Functions worker.
 */

import * as functions from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import * as admin from 'firebase-admin';

admin.initializeApp();

const VALID_ROLES = new Set(['user', 'technician', 'moderator', 'admin']);

export const setUserRole = functions.onCall(async (request) => {
  if (!request.auth || !request.auth.token.email_verified) {
    throw new functions.HttpsError('unauthenticated', 'Verified authentication required.');
  }

  const callerUid = request.auth.uid;
  const adminDoc = await admin.firestore().collection('admins').doc(callerUid).get();
  if (!adminDoc.exists && request.auth.token.email !== process.env.BOOTSTRAP_ADMIN_EMAIL) {
    throw new functions.HttpsError('permission-denied', 'Admin privileges required.');
  }

  const { targetUid, role } = request.data as { targetUid?: string; role?: string };
  if (!targetUid || !role || !VALID_ROLES.has(role)) {
    throw new functions.HttpsError('invalid-argument', 'Valid targetUid and role required.');
  }

  await admin.firestore().collection('users').doc(targetUid).update({
    role,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  if (role === 'admin') {
    await admin.firestore().collection('admins').doc(targetUid).set({
      grantedBy: callerUid,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  } else {
    await admin.firestore().collection('admins').doc(targetUid).delete();
  }

  await admin.firestore().collection('admin_logs').add({
    actorUid: callerUid,
    action: 'UPDATE_USER_ROLE',
    target: targetUid,
    details: `Assigned role ${role}`,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { ok: true, targetUid, role };
});

export const verifyDevicePairing = functions.onCall(async (request) => {
  if (!request.auth || !request.auth.token.email_verified) {
    throw new functions.HttpsError('unauthenticated', 'Verified authentication required.');
  }

  const { deviceId, pairingCode } = request.data as { deviceId?: string; pairingCode?: string };
  if (!deviceId || !pairingCode) {
    throw new functions.HttpsError('invalid-argument', 'deviceId and pairingCode are required.');
  }

  // Validate HMAC pairing token issued at factory flashing time against Secret Manager key.
  logger.info('Device pairing request received', { deviceId, uid: request.auth.uid });
  return {
    ok: false,
    status: 'requires_factory_secret',
    message: 'Configure PAIRING_HMAC_SECRET in Firebase Secret Manager before enabling live factory claim.',
  };
});
