# Security Specification & Payload-First TDD

## 1. Data Invariants
1. Every document under `/users/{userId}/...` MUST belong strictly to `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. `ownerId` inside every document MUST match both the path wildcard `userId` and `request.auth.uid`, and is immutable on update.
3. `createdAt` MUST equal `request.time` on create and remain immutable on update. `updatedAt` MUST equal `request.time` on create and update.
4. `AlertConfig` contains PII (`emailAddress`, `telegramChatId`) and MUST only be readable and writable by `isOwner(userId)` — never via blanket `isSignedIn()`.
5. `AlertLog` documents are append-only audit logs: once created, `update` is strictly denied (`allow update: if false;`), while owners can delete logs if clearing history.
6. All path document IDs MUST pass `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) on single-document operations (`get`, `create`, `update`, `delete`).
7. All `allow list` rules explicitly validate `resource.data.ownerId == request.auth.uid` in addition to `isOwner(userId)`.
8. Every `BorrowPosition` MUST enforce `marginCallLtvPct <= liquidationLtvPct`, `collateralBtc > 0`, `borrowedUsd >= 0`, and strict allowlisted keys (`hasAll` + `hasOnly`).
9. Every `WatchedWallet` MUST enforce valid EVM (`0x...`) or Bitcoin (`bc1...`, `1...`, `3...`) address pattern and allowlisted network enum.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Create**: User A tries to create `/users/userA/positions/pos1` with `ownerId: "userB"`. -> DENIED.
2. **Cross-Tenant Path Escape**: User A tries to read or write `/users/userB/positions/pos1`. -> DENIED.
3. **Unverified Email Bypass**: User A with `email_verified: false` tries to create a `BorrowPosition`. -> DENIED.
4. **Shadow / Ghost Field Injection**: User A creates a `BorrowPosition` with extra field `isAdmin: true`. -> DENIED (`hasOnly`).
5. **PII Blanket Read Attempt**: User B tries to `get` `/users/userA/alertConfig/settings`. -> DENIED.
6. **Document ID Poisoning**: User A tries to create `/users/userA/positions/bad$$id!with<script>` or 200-char ID. -> DENIED (`isValidId`).
7. **Immortal Field Tampering**: User A updates a `BorrowPosition` attempting to modify `createdAt` or `ownerId`. -> DENIED.
8. **Timestamp Forgery**: User A creates a `BorrowPosition` with backdated `createdAt` (`createdAt != request.time`). -> DENIED.
9. **Value Poisoning on Update**: User A updates `collateralBtc` to `-5` or `"not-a-number"`, or sets `marginCallLtvPct: 95` > `liquidationLtvPct: 80`. -> DENIED (`isValidBorrowPosition`).
10. **String Size Exhaustion**: User A creates a `BorrowPosition` with a 5,000-character `name`. -> DENIED (`size() <= 80`).
11. **Invalid Wallet Address Injection**: User A creates a `WatchedWallet` with `address: "javascript:alert(1)"`. -> DENIED (`matches(...)`).
12. **Audit Log Tampering**: User A tries to `update` an existing `/users/userA/alertLogs/log1` to rewrite alert history. -> DENIED (`allow update: if false`).
