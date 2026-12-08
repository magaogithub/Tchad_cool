# Security Specification — TCHAD COOL Firestore Rules

## 1. Data Invariants
1. PII (`email`, `phone`) is strictly isolated in `/users/{userId}/private/{docId}` and readable only by the owner (`request.auth.uid == userId`) or verified admins (`isAdmin()`).
2. Non-admin users cannot self-assign privileged roles (`super_admin`, `admin`) during `/users/{userId}` creation or escalate their own `role` during updates.
3. Every `plantation_projects`, `priority_sites`, `analysis_runs`, and `study_zones` document must carry `ownerId == request.auth.uid` on creation, immutable `ownerId` and `createdAt` on updates, and server-verified `request.time` timestamps.
4. Subcollection `/plantation_projects/{projectId}/inspections/{inspectionId}` enforces parent existence (`exists(/databases/.../plantation_projects/$(projectId))`) and owner/admin authorization.
5. Terminal state lock: once a `plantation_projects` document reaches `status == 'termine'`, non-admin users cannot modify it.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/users/{uid}/private/info`.
2. Authenticated non-owner reading another user's `/users/{otherUid}/private/info`.
3. Self-escalation on `/users/{uid}` create with `role: "super_admin"`.
4. Self-escalation on `/users/{uid}` update changing `role` from `"observer"` to `"admin"`.
5. Shadow field injection (`isVerified: true`) on `/plantation_projects/{id}` create.
6. Spoofed `ownerId` (set to victim UID) on `/plantation_projects/{id}` create.
7. Client-forged `createdAt` timestamp not equal to `request.time`.
8. Oversized string (> 128 chars) in document ID path variable `{projectId}`.
9. Updating a `plantation_projects` document after `status` is already `'termine'` (non-admin).
10. Creating an orphaned `/plantation_projects/nonexistent_id/inspections/{id}`.
11. Unscoped `list` attempt on `/study_zones` by non-owner without `ownerId == request.auth.uid`.
12. Unverified email (`email_verified == false`) attempting write to `/priority_sites/{id}`.
