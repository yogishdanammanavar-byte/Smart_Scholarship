# CommunityConnect Security Specification (Batches 1 & 2)

## 1. Data Invariants
1. **Profile Isolation**: Every `/studentProfiles/{userId}` document belongs strictly to `request.auth.uid == userId`, must carry `uid == userId`, and must never be readable or writable by other students.
2. **Verified Write Gate**: Standard student writes across profiles, documents, eligibility results, recommendations, and tracked opportunities require `request.auth != null && request.auth.token.email_verified == true`.
3. **Document Integrity & Non-Self-Verification**: Student uploads under `/studentProfiles/{userId}/documents/{documentId}` must bind `ownerUid == request.auth.uid`, enforce `storagePath` prefix `student-documents/{userId}/`, constrain `fileSizeBytes <= 5242880`, and **forbid** students from setting `verificationStatus` to `Verified` or `Rejected`.
4. **Eligibility & Recommendation Privacy**: `/studentProfiles/{userId}/eligibilityResults/{opportunityId}` and `/studentProfiles/{userId}/recommendations/{opportunityId}` must bind `ownerUid == userId`, keep all student-specific evaluations private to the owner or admin, and enforce deduplicated keyed document IDs (`opportunityId`).
5. **Tracking & Audit Integrity**: `/studentProfiles/{userId}/trackedOpportunities/{opportunityId}` enforces `ownerUid == userId`, immutable `createdAt`/`opportunityId`, valid `applicationStatus` enum, and audit-preserving soft removal (`trackingState: 'removed'`, `reminderStatus: 'cancelled'`).
6. **Admin Authorization Isolation**: `/opportunities/{opportunityId}` and `/discoveredOpportunities/{discoveryId}` writes require `isAdmin()`, backed by `/admins/{request.auth.uid}` or verified bootstrap admin email—never a client-supplied role field.
7. **Publication Visibility**: Non-admin reads/lists on `/opportunities/{opportunityId}` are strictly restricted to `resource.data.publicationStatus == 'published'`.
8. **Temporal Integrity**: `createdAt` / `generatedAt` must equal `request.time` and stay immutable; `updatedAt` must equal `request.time` on create and update.

## 2. Adversarial ("Dirty Dozen") Payloads Rejected by Rules
1. Unauthenticated `get` on `/studentProfiles/uid_a` -> `PERMISSION_DENIED`.
2. Student A `get` or `list` on `/studentProfiles/uid_b/documents`, `eligibilityResults`, `recommendations`, or `trackedOpportunities` -> `PERMISSION_DENIED`.
3. Student A creating `/studentProfiles/uid_a` with `uid: "uid_b"` -> `PERMISSION_DENIED`.
4. Student A creating `/studentProfiles/uid_a` with an unallowed ghost field `isAdmin: true` -> `PERMISSION_DENIED`.
5. Student A updating `/studentProfiles/uid_a` and mutating `createdAt` -> `PERMISSION_DENIED`.
6. Student A creating a document with `verificationStatus: "Verified"` -> `PERMISSION_DENIED`.
7. Student A updating a document's `verificationStatus` to `"Verified"` -> `PERMISSION_DENIED`.
8. Student A writing `recommendations/opp_1` with `ownerUid: "uid_b"` -> `PERMISSION_DENIED`.
9. Student A updating `trackedOpportunities/opp_1` with invalid `applicationStatus: "AutoApproved"` or mutating `ownerUid` -> `PERMISSION_DENIED`.
10. Ordinary student creating or updating `/opportunities/sch_x` or `/discoveredOpportunities/disc_1` -> `PERMISSION_DENIED`.
11. Ordinary student listing `draft` or `suspended` documents in `/opportunities` or listing `/discoveredOpportunities` -> `PERMISSION_DENIED`.
12. Unverified-email user attempting to write `/studentProfiles/{uid}/...` or spoofing admin email with `email_verified: false` -> `PERMISSION_DENIED`.

## 3. Phase 8 Notification Security Invariants
9. **Preference & Consent Isolation**: `/userNotificationPreferences/{userId}` is strictly owner/admin readable and writable (`isOwner(userId) && isVerifiedUser()`), with immutable `uid`/`createdAt` and server-timestamp validation.
10. **Job Deduplication & Anti-Spoof Status**: `/notificationJobs/{jobId}` requires `ownerUid == request.auth.uid`, valid deterministic `jobId`, and forbids student clients from marking jobs `'delivered'` or updating immutable `dedupeKey`/`ownerUid` fields; delivered jobs are terminal for student edits.
11. **Immutable Delivery Audit Logs**: `/notificationLogs/{logId}` allows student read/list only where `resource.data.ownerUid == request.auth.uid`, blocks student updates/deletes, and rejects any client write claiming `deliveryStatus == 'delivered'` or `webhookVerified == true` (reserved strictly for verified backend webhook handlers via Admin SDK).
12. **Credential Isolation**: Resend and MSG91 API keys and webhook secrets never appear in `VITE_*` variables or client bundles; webhook handlers verify Svix HMAC-SHA256 and MSG91 HMAC/token signatures before recording delivery status.

## 4. Phase 9 Admin Dashboard & RBAC Security Invariants
13. **Three-Role Least Privilege**: Role enforcement recognizes `student`, `content_admin`, and `super_admin` via verified Firebase custom claims or server-managed `/admins/{uid}` (`status == 'active'`). Only backend Admin SDK processes (`assignAdminRole` / `/api/admin/roles/assign` restricted to `super_admin`) may write `/admins/{uid}` (`allow write: if false;` in client rules).
14. **Private Certificate Isolation**: Admins can review profile completion and manage `/studentAccountStatuses/{userId}`, but `/studentProfiles/{userId}/documents/{documentId}` and Storage paths `student-documents/{userId}/...` stay strictly isolated to `request.auth.uid == userId` (`isOwner(userId)`).
15. **Verification & Publication Guardrail**: Opportunities support `Draft`, `Pending Verification`, `Verified`, `Published`, `Suspended`, `Expired`, `Rejected`, and `Demonstration Record`, persisting `officialSourceUrl`, `lastVerifiedDate`, `verifiedBy`, and `verificationHistory`.
16. **Immutable Admin Audit Logs**: `/adminAuditLogs/{logId}` binds `actorUid == request.auth.uid`, requires `createdAt == request.time`, and forbids client updates or deletes (`allow update, delete: if false;`).
17. **Controlled Document Requirements & Account Statuses**: `/documentRequirements/{requirementId}` and `/studentAccountStatuses/{userId}` allow writes strictly by verified administrators (`isAdmin()`).


