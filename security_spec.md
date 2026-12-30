# Firestore Security Specification

## Data Invariants

1. **Thread Ownership**: Every document in `/conversations/{conversationId}` must belong to an authenticated user (`userId == request.auth.uid`), and `userId` and `createdAt` are immutable after creation.
2. **Master Gate on Messages**: Every message read, list, create, or delete under `/conversations/{conversationId}/messages/{messageId}` requires the caller to own the parent `/conversations/{conversationId}` document.
3. **Referential Integrity**: A message's `conversationId` must match the path parameter `{conversationId}`, and its `userId` must match `request.auth.uid`.
4. **Strict Schema & Volumetric Limits**:
   - Conversation: `userId` (1–128 chars, `^[a-zA-Z0-9_\-]+$`), optional `title` (≤ 120 chars), optional `lastMessage` (≤ 160 chars), `createdAt` (timestamp, equals `request.time` on create), optional `updatedAt` (timestamp, equals `request.time` on create/update). No shadow fields allowed.
   - Message: `conversationId` (1–128 chars, `^[a-zA-Z0-9_\-]+$`), `userId` (1–128 chars, `^[a-zA-Z0-9_\-]+$`), `role` in `['user', 'assistant']`, `content` (1–5000 chars), `createdAt` (timestamp, equals `request.time` on create). Messages are immutable (updates forbidden).
5. **Query Security**: `allow list` on `/conversations` requires `resource.data.userId == request.auth.uid`.
6. **Path Hardening**: All single-document operations (`get`, `create`, `update`, `delete`) validate document IDs with `isValidId()`.

## Dirty Dozen Adversarial Payloads

1. Unauthenticated read of `/conversations/{id}` → DENIED.
2. User B reading or listing User A's `/conversations` → DENIED.
3. Creating a conversation with `userId` set to another user's UID → DENIED.
4. Creating a conversation with a shadow field `{ isAdmin: true }` → DENIED.
5. Creating a conversation with a forged client `createdAt` (not `request.time`) → DENIED.
6. Updating a conversation to reassign `userId` or alter `createdAt` → DENIED.
7. Updating a conversation with a 500-char `title` (> 120 limit) → DENIED.
8. Updating a conversation with an unallowed field `{ extra: 1 }` → DENIED.
9. User B creating a message inside User A's conversation → DENIED.
10. Creating a message where `conversationId` mismatches the path parameter → DENIED.
11. Creating a message with `role: "system"` or `content` > 5000 chars → DENIED.
12. Updating an existing message (messages are immutable) → DENIED.
