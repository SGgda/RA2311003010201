```markdown
# Notification System Design

## Stage 1

### Core Actions the Notification Platform Should Support

1. Fetch all notifications for a logged-in student
2. Mark a notification as read
3. Mark all notifications as read
4. Delete a notification
5. Get unread notification count

### REST API Endpoints

#### 1. Get All Notifications

**GET** `/api/notifications`

Headers:
```
Authorization: Bearer <token>
Content-Type: application/json
```

Response 200:
```json
{
  "notifications": [
    {
      "id": "uuid",
      "type": "Placement",
      "message": "string",
      "isRead": false,
      "createdAt": "2026-04-22T17:49:54Z"
    }
  ]
}
```

#### 2. Get Unread Notification Count

**GET** `/api/notifications/unread/count`

Headers:
```
Authorization: Bearer <token>
```

Response 200:
```json
{
  "unreadCount": 5
}
```

#### 3. Mark a Single Notification as Read

**PATCH** `/api/notifications/:id/read`

Headers:
```
Authorization: Bearer <token>
```

Response 200:
```json
{
  "message": "Notification marked as read"
}
```

#### 4. Mark All Notifications as Read

**PATCH** `/api/notifications/read-all`

Headers:
```
Authorization: Bearer <token>
```

Response 200:
```json
{
  "message": "All notifications marked as read"
}
```

#### 5. Delete a Notification

**DELETE** `/api/notifications/:id`

Headers:
```
Authorization: Bearer <token>
```

Response 200:
```json
{
  "message": "Notification deleted successfully"
}
```

### Real-Time Notification Mechanism

I would use **WebSockets** via **Socket.io** for real-time notifications.

**Why WebSockets:**
- HTTP polling repeatedly hits the DB on every interval — wasteful at scale
- Server-Sent Events (SSE) are one-directional only
- WebSockets provide a persistent, full-duplex connection — ideal for instant push notifications to specific students

**Flow:**
1. Student logs in → client opens a WebSocket connection to the server
2. Server maps the student's ID to their socket connection
3. When a new notification is triggered (e.g. placement alert), the server pushes it directly to that student's socket
4. Client receives and displays it instantly with no polling needed
```




```markdown
## Stage 2

### Database Choice

I would use **PostgreSQL** (relational database) for storing notifications.

**Why PostgreSQL:**
- Notifications have a well-defined, consistent structure (id, studentID, type, message, isRead, createdAt) — relational model fits perfectly
- Strong ACID guarantees ensure no notification is lost or duplicated
- Powerful querying with filters, joins, and ordering out of the box
- Mature support for indexing which is critical at scale

### DB Schema

```sql
CREATE TABLE students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  rollNo VARCHAR(100) UNIQUE NOT NULL,
  createdAt TIMESTAMP DEFAULT NOW()
);

CREATE TYPE notification_type AS ENUM ('Placement', 'Result', 'Event');

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  studentID UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  type notification_type NOT NULL,
  message TEXT NOT NULL,
  isRead BOOLEAN DEFAULT FALSE,
  createdAt TIMESTAMP DEFAULT NOW()
);
```

### Problems as Data Volume Increases

- **Query slowdown:** With 50,000 students and millions of notifications, a simple `SELECT * FROM notifications WHERE studentID = ?` becomes very slow without indexes
- **Storage bloat:** Old read notifications accumulate and slow down scans
- **Write contention:** High concurrent inserts during bulk notification events (e.g. placement season) can cause lock contention
- **Memory pressure:** Loading all notifications for a student in one query becomes expensive

### How to Solve These Problems

- Add indexes on `studentID`, `isRead`, and `createdAt` for fast filtered queries
- Implement pagination — never fetch all notifications at once
- Archive or soft-delete old read notifications to keep the active table lean
- Use a message queue (e.g. Redis, RabbitMQ) for bulk notification inserts to avoid write spikes

### SQL Queries Based on Stage 1 APIs

#### Get all notifications for a student
```sql
SELECT id, type, message, isRead, createdAt
FROM notifications
WHERE studentID = $1
ORDER BY createdAt DESC;
```

#### Get unread notification count
```sql
SELECT COUNT(*) AS unreadCount
FROM notifications
WHERE studentID = $1 AND isRead = FALSE;
```

#### Mark a single notification as read
```sql
UPDATE notifications
SET isRead = TRUE
WHERE id = $1 AND studentID = $2;
```

#### Mark all notifications as read
```sql
UPDATE notifications
SET isRead = TRUE
WHERE studentID = $1 AND isRead = FALSE;
```

#### Delete a notification
```sql
DELETE FROM notifications
WHERE id = $1 AND studentID = $2;
```
```


```markdown
## Stage 3

### Analysis of the Existing Query

```sql
SELECT * FROM notifications
WHERE studentID = 1042 AND isRead = false
ORDER BY createdAt DESC;
```

### Why This Query is Slow

- `SELECT *` fetches all columns including potentially large `message` text fields — this increases I/O unnecessarily
- With 50,000 students and 5,000,000 notifications, there is no index on `studentID` or `isRead`, so PostgreSQL performs a full table scan on every request
- `ORDER BY createdAt DESC` without an index forces an expensive in-memory sort on the filtered result set

### What to Change

Replace `SELECT *` with only the columns the frontend actually needs:

```sql
SELECT id, type, message, isRead, createdAt
FROM notifications
WHERE studentID = $1 AND isRead = FALSE
ORDER BY createdAt DESC;
```

Add a **composite index** on the most commonly filtered columns together:

```sql
CREATE INDEX idx_notifications_student_unread
ON notifications (studentID, isRead, createdAt DESC);
```

This index allows PostgreSQL to satisfy the `WHERE` and `ORDER BY` in a single index scan instead of a full table scan.

### Is Adding Indexes on Every Column Good Advice?

No, this is not effective advice. While indexes speed up reads, they slow down every `INSERT`, `UPDATE`, and `DELETE` because the index must be updated alongside the table. They also consume significant additional storage. Indexes should be added selectively — only on columns that appear frequently in `WHERE`, `ORDER BY`, or `JOIN` clauses. Blindly indexing every column would degrade write performance significantly, which is unacceptable in a notification system that handles high-volume inserts.

### Likely Computation Cost After Fix

Before the fix, the query cost is **O(N)** — a full table scan across all 5,000,000 rows. After adding the composite index, the cost drops to approximately **O(log N + K)** where K is the number of matching unread notifications for that student — dramatically faster.

### Query to Find All Students Who Got a Placement Notification in the Last 7 Days

```sql
SELECT DISTINCT s.id, s.name, s.email, s.rollNo
FROM students s
JOIN notifications n ON s.id = n.studentID
WHERE n.type = 'Placement'
AND n.createdAt >= NOW() - INTERVAL '7 days';
```
```



```markdown
## Stage 4

### Problem

Notifications are being fetched from the database on every page load for every student. With 50,000 students, this means thousands of DB queries per minute during peak hours, overwhelming the database and causing slow response times.

### Suggested Solution: Caching with Redis

I would introduce a **Redis cache** layer between the application and the database. When a student's notifications are requested, the server first checks Redis. If the data exists in cache, it is returned immediately without hitting the database. If not, the database is queried and the result is stored in Redis for subsequent requests.

**Cache key structure:**
```
notifications:<studentID>
unread_count:<studentID>
```

**Cache invalidation strategy:**
- When a new notification is created for a student, delete that student's cache entry so the next request fetches fresh data
- When a student marks notifications as read, invalidate their cache immediately
- Set a TTL (time-to-live) of 5 minutes as a fallback to prevent stale data

### Tradeoffs

**Redis Caching:**
- Pros: Dramatically reduces DB load, sub-millisecond response times for cached data, scales well
- Cons: Cache invalidation logic adds complexity, slight risk of serving stale data if invalidation is missed, additional infrastructure to maintain

**Alternative 1 — Pagination without caching:**
- Pros: Simple to implement, always returns fresh data
- Cons: Still hits the DB on every page load, doesn't solve the overload problem at scale

**Alternative 2 — Database Read Replicas:**
- Pros: Distributes read load across multiple DB instances, no stale data risk
- Cons: Replication lag can cause inconsistency, more expensive infrastructure, doesn't reduce query count

**Alternative 3 — HTTP Response Caching (ETags):**
- Pros: Reduces server load by letting clients cache responses
- Cons: First request still hits the server, not effective when notifications change frequently

### Recommended Approach

Redis caching with proper invalidation on write operations is the most effective solution. It reduces DB load by up to 90% during peak hours while keeping data reasonably fresh. Combined with the composite index added in Stage 3, the system can handle 50,000 students efficiently.
```


```markdown
## Stage 5

### Shortcomings of the Current Implementation

```
function notify_all(student_ids: array, message: string):
    for student_id in student_ids:
        send_email(student_id, message)
        save_to_db(student_id, message)
        push_to_app(student_id, message)
```

**Problems:**

1. **Sequential processing:** The loop processes one student at a time. For 50,000 students, if each iteration takes even 100ms, the total time is 5,000 seconds — completely unacceptable
2. **No fault tolerance:** If `send_email` fails for student 200, the entire loop stops. The remaining 49,800 students never get notified
3. **Tight coupling:** Email sending, DB insert, and push notification all happen synchronously in the same loop. One slow or failing service blocks the others
4. **No retry mechanism:** Failed operations are lost permanently with no way to retry them
5. **DB write spike:** 50,000 sequential DB inserts in a tight loop causes severe write contention and can crash the database

### What Happened When send_email Failed at Student 200

The loop threw an error and halted. Students 201 to 50,000 received neither an email nor an in-app notification. The DB may have partial records for the first 200 students only, leaving the system in an inconsistent state.

### Should DB Save and Email Happen Together?

No. They should be decoupled. Email delivery is an external API call that can fail, be slow, or time out. The DB insert is an internal operation that should always succeed regardless of email status. Tying them together means an email provider outage causes data loss in your own database — which is unacceptable.

### Redesigned Implementation

**Core idea:** Use a **message queue** (e.g. Redis Queue or RabbitMQ). The `notify_all` function only enqueues jobs. Separate workers process emails, DB inserts, and push notifications independently and in parallel.

**Revised pseudocode:**

```
function notify_all(student_ids: array, message: string):
    for student_id in student_ids:
        enqueue("notification_jobs", { student_id, message })
    log("backend", "info", "service", "All notification jobs enqueued successfully")

// Worker 1 — handles DB insert
function db_worker(job):
    try:
        save_to_db(job.student_id, job.message)
    except error:
        retry(job, max_attempts=3)
        log("backend", "error", "db", "DB insert failed for student: " + job.student_id)

// Worker 2 — handles email
function email_worker(job):
    try:
        send_email(job.student_id, job.message)
    except error:
        retry(job, max_attempts=3)
        log("backend", "error", "service", "Email failed for student: " + job.student_id)

// Worker 3 — handles push notification
function push_worker(job):
    try:
        push_to_app(job.student_id, job.message)
    except error:
        retry(job, max_attempts=3)
        log("backend", "error", "service", "Push notification failed for student: " + job.student_id)
```

**Why this works:**
- `notify_all` returns instantly after enqueuing — no blocking
- Workers process jobs in parallel across multiple instances
- Each worker has independent retry logic — email failure never affects DB insert
- Failed jobs are retried up to 3 times before being moved to a dead-letter queue for manual inspection
- DB insert always happens regardless of email or push notification status
- The system remains consistent even if one service is down
```



```markdown
## Stage 6

### Approach for Priority Inbox

To display the top 'n' most important unread notifications, I rank notifications using a combination of **type weight** and **recency**.

**Type weights:**
- Placement → 3 (highest)
- Result → 2
- Event → 1 (lowest)

**Ranking formula:**

Each notification gets a priority score calculated as:

```
priorityScore = typeWeight * 1000 + (1 / millisecondsSinceCreated)
```

This ensures type weight is the dominant factor, while recency acts as a tiebreaker within the same type.

### Maintaining Top 10 Efficiently as New Notifications Arrive

Since new notifications keep coming in, I use a **Min-Heap of size n**. As each new notification arrives:
- If the heap has fewer than n items, insert directly
- If the new notification's priority score is higher than the minimum in the heap, replace the minimum with the new one

This gives **O(log n)** insertion per notification and always maintains the top n without re-sorting the entire list — making it efficient at scale.

### Fetching and Ranking

- Fetch all notifications from the provided API
- Calculate priority score for each notification
- Return the top 10 sorted by priority score descending
```

