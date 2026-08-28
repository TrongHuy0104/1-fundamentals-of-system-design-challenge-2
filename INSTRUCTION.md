Listed directory challenge-2
Viewed README.md:1-108
Viewed nginx.conf:1-34
Viewed docker-compose.yaml:1-37
Viewed benchmark.js:1-81
Viewed failover-demo.js:1-116
Listed directory src
Listed directory status
Viewed status.controller.ts:1-33
Viewed status.service.ts:1-71
Listed directory system-design-mastery

Dưới đây là giải thích toàn diện về **ý tưởng kiến trúc**, **chi tiết các bước thực hiện** trong [Challenge 2](file:///d:/Workspace/System%20Design%20Mastery/system-design-mastery/challenge-2/README.md) và **kịch bản kiểm thử thủ công (Manual Test Suite)** từng bước chi tiết.

---

## 1. Ý tưởng cốt lõi của Challenge 2 (Core Concepts & Architecture)

Trong thiết kế hệ thống thực tế, hệ thống phải đối mặt với 2 vấn đề lớn:
1. **Nút thắt cổ chai hiệu năng (Bottleneck with CPU-bound tasks)**: Node.js chạy single-thread event loop. Nếu gặp tác vụ nặng (tính toán, mã hóa, xử lý ảnh), 1 request sẽ chặn (block) toàn bộ các request khác, làm **Tail Latency (p95/p99)** tăng vọt.
   - **Giải pháp**: **Horizontal Scaling** (Mở rộng theo chiều ngang) — triển khai nhiều replica và dùng Nginx để phân phối tải luân phiên (Round-Robin).
2. **Điểm lỗi đơn lẻ & gián đoạn dịch vụ (Single Point of Failure - SPOF)**: Khi một container/server bị sập đột ngột (OOM, crash, restart):
   - **Giải pháp**: **Active Zero-Downtime Failover** — Nginx phát hiện kết nối lỗi tức thì (`proxy_connect_timeout 1s`) và tự động dồn request sang replica còn sống (`proxy_next_upstream`) mà **không trả lỗi `502 Bad Gateway` về cho client**.

### Sơ đồ kiến trúc (Architecture Flow)

```
[ Client / Tester / Autocannon ]
              │
              ▼ (Port 8080)
┌───────────────────────────────────────────┐
│         Nginx Load Balancer               │
│  - Docker DNS Resolver: 127.0.0.11 (TTL 1s)│
│  - Round-Robin distribution               │
│  - Active Failover (proxy_next_upstream)  │
└─────────────────────┬─────────────────────┘
                      │
        ┌─────────────┼─────────────┐
        │ (RoundRobin)│             │
        ▼             ▼             ▼
┌──────────────┐┌──────────────┐┌──────────────┐
│status-service││status-service││status-service│
│ (Replica 1)  ││ (Replica 2)  ││ (Replica 3)  │
│ Container ID ││ Container ID ││ Container ID │
│  "f640a8..." ││  "89e57c..." ││  "4b4765..." │
└──────────────┘└──────────────┘└──────────────┘
```

---

## 2. Chi tiết các bước thực hiện trong Challenge 2

Hệ thống được chia thành 4 lớp cấu phần chính:

### Bước 1: Xây dựng Backend Service (NestJS)
Được triển khai trong thư mục [src/status/](file:///d:/Workspace/System%20Design%20Mastery/system-design-mastery/challenge-2/src/status/):
- [status.controller.ts](file:///d:/Workspace/System%20Design%20Mastery/system-design-mastery/challenge-2/src/status/status.controller.ts) & [status.service.ts](file:///d:/Workspace/System%20Design%20Mastery/system-design-mastery/challenge-2/src/status/status.service.ts):
  - `GET /api/status`: Trả về `servedBy: os.hostname()` (chính là Container ID trong Docker) và timestamp.
  - `GET /api/heavy?load=1000000`: Tác vụ CPU-bound tính toán $1.000.000$ phép tính `Math.sqrt(i) * Math.atan(i)`, tiêu tốn ~15-50ms CPU liên tục để block event loop của node đó.
  - `GET /api/metrics`: Thống kê `requestCount`, `uptimeSeconds`, `memoryUsageMB` trên từng replica.
- [Dockerfile](file:///d:/Workspace/System%20Design%20Mastery/system-design-mastery/challenge-2/Dockerfile): Tối ưu multi-stage build (Alpine Node), expose cổng 3000.

---

### Bước 2: Cấu hình Nginx Load Balancer & Zero-Downtime Failover
Được cấu hình trong [nginx.conf](file:///d:/Workspace/System%20Design%20Mastery/system-design-mastery/challenge-2/nginx.conf):
1. **Dynamic DNS Resolution**:
   ```nginx
   resolver 127.0.0.11 valid=1s ipv6=off;
   set $backend "http://status-service:3000";
   proxy_pass $backend;
   ```
   - `127.0.0.11` là DNS server nội bộ của Docker engine.
   - `valid=1s` kết hợp biến `$backend`: Buộc Nginx phân giải lại DNS liên tục (1 giây 1 lần). Nhờ đó, khi bạn `docker compose up --scale status-service=5`, Nginx nhận diện ngay 2 container mới mà **không cần restart hoặc reload Nginx**.
2. **Active Failover (Zero-Downtime)**:
   ```nginx
   proxy_next_upstream error timeout invalid_header http_500 http_502 http_503 http_504;
   proxy_next_upstream_tries 3;
   proxy_connect_timeout 1s;
   ```
   - `proxy_connect_timeout 1s`: Nếu 1 node bị kill hoặc sập nguồn, TCP SYN handshake sẽ bị từ chối (Connection Refused) hoặc timeout sau 1s.
   - `proxy_next_upstream`: Khi gặp lỗi kết nối/50x, Nginx lập tức chuyển request sang IP của replica kế tiếp và thử lại tối đa 3 lần (`proxy_next_upstream_tries 3`). Client hoàn toàn nhận về `200 OK`.

---

### Bước 3: Đóng gói với Docker Compose Orchestration
Được cấu hình trong [docker-compose.yaml](file:///d:/Workspace/System%20Design%20Mastery/system-design-mastery/challenge-2/docker-compose.yaml):
- Gom nhóm `nginx` và `status-service` trong cùng một network `challenge-2-network`.
- Định nghĩa Healthcheck cho `status-service` (`interval: 10s`, `start_period: 15s`) để đảm bảo container sẵn sàng trước khi tiếp nhận traffic.

---

### Bước 4: Đo lường qua Benchmark & Automation Scripts
- [scripts/benchmark.js](file:///d:/Workspace/System%20Design%20Mastery/system-design-mastery/challenge-2/scripts/benchmark.js): Tự động scale 1 $\rightarrow$ 3 $\rightarrow$ 5 replicas, dùng thư viện `autocannon` bắn tải 10 kết nối đồng thời trong 10 giây, thu thập số liệu p50, p90, p95, p99, RPS.
- [scripts/failover-demo.js](file:///d:/Workspace/System%20Design%20Mastery/system-design-mastery/challenge-2/scripts/failover-demo.js): Duy trì luồng traffic 5 req/giây. Tại giây thứ 5, dùng lệnh `docker kill` 1 replica để kiểm chứng tỷ lệ lỗi $0\%$ (100% Availability).

---

## 3. Kịch bản Test thủ công các kịch bản (Manual Testing Scenarios)

Bạn có thể mở terminal (PowerShell trên Windows hoặc Git Bash) tại thư mục `d:\Workspace\System Design Mastery\system-design-mastery\challenge-2` để thực hiện từng kịch bản sau:

---

### Kịch bản 1: Kiểm tra cân bằng tải (Round-Robin Load Balancing)
> **Mục tiêu**: Xác nhận Nginx phân phối đều các request đến các container khác nhau.

**Bước 1.1**: Khởi động hệ thống với 3 replicas:
```powershell
docker compose -p challenge-2-system-design up -d --scale status-service=3
```

**Bước 1.2**: Kiểm tra 3 container backend đang chạy:
```powershell
docker ps --filter "name=challenge-2-system-design-status-service"
```

**Bước 1.3**: Gửi 6 request liên tiếp bằng vòng lặp PowerShell:
```powershell
1..6 | ForEach-Object { (Invoke-RestMethod -Uri "http://localhost:8080/api/status").servedBy }
```
*(Hoặc dùng `curl.exe -s http://localhost:8080/api/status`)*

**Kết quả kỳ vọng**:
- Danh sách trả về chứa 3 mã container ID khác nhau luân phiên (ví dụ: `f640a8e96bc2`, `89e57cc78e4e`, `4b47654e287d`, `f640a8e96bc2`, ...).

---

### Kịch bản 2: Kiểm tra Horizontal Scaling & Độ trễ p95/p99 dưới tải nặng
> **Mục tiêu**: So sánh thời gian phản hồi giữa 1 replica và 3-5 replicas khi xử lý tác vụ CPU-bound `/api/heavy`.

**Bước 2.1**: Scale về **1 replica**:
```powershell
docker compose -p challenge-2-system-design up -d --scale status-service=1
Start-Sleep -Seconds 5
```

**Bước 2.2**: Chạy load test với `npx autocannon` (10 kết nối đồng thời trong 10 giây):
```powershell
npx --yes autocannon -c 10 -d 10 "http://localhost:8080/api/heavy?load=1000000"
```
*Ghi nhận lại: RPS (~80-90 req/s), p95 / p99 Latency (~150-180ms).*

**Bước 2.3**: Scale lên **3 replicas**:
```powershell
docker compose -p challenge-2-system-design up -d --scale status-service=3
Start-Sleep -Seconds 10
```

**Bước 2.4**: Bắn tải lại với cùng thông số:
```powershell
npx --yes autocannon -c 10 -d 10 "http://localhost:8080/api/heavy?load=1000000"
```

**Kết quả kỳ vọng**:
- **RPS**: Tăng gần gấp 2-2.5 lần (từ ~85 req/s lên ~190+ req/s).
- **p99 Latency**: Giảm rõ rệt (từ ~170ms xuống còn < 130ms).

---

### Kịch bản 3: Kiểm tra Zero-Downtime Failover (Sập node đột ngột)
> **Mục tiêu**: Chứng minh Nginx tự động retry sang node còn sống khi 1 container bị `docker kill` mà client không bị lỗi 502.

**Bước 3.1**: Chuẩn bị 3 replicas:
```powershell
docker compose -p challenge-2-system-design up -d --scale status-service=3
```

**Bước 3.2**: Mở **Terminal 1** — Chạy vòng lặp gửi request liên tục (mỗi 0.3s gửi 1 request):
```powershell
while ($true) {
    try {
        $res = Invoke-RestMethod -Uri "http://localhost:8080/api/status" -TimeoutSec 2
        Write-Host "[$((Get-Date).ToString('HH:mm:ss.fff'))] 🟢 Status: 200 | Node: $($res.servedBy)" -ForegroundColor Green
    } catch {
        Write-Host "[$((Get-Date).ToString('HH:mm:ss.fff'))] 🔴 ERROR: $($_.Exception.Message)" -ForegroundColor Red
    }
    Start-Sleep -Milliseconds 300
}
```

**Bước 3.3**: Mở **Terminal 2** — Lấy ID của 1 container backend và tiến hành kill đột ngột:
```powershell
# Xem danh sách container
docker ps --filter "name=challenge-2-system-design-status-service"

# Kill 1 container bất kỳ (thay ID tương ứng)
docker kill challenge-2-system-design-status-service-2
```

**Kết quả kỳ vọng**:
- Tại **Terminal 1**, **không có bất kỳ dòng log màu đỏ (ERROR 502/504) nào xuất hiện**.
- Request vốn chuẩn bị gửi vào container vừa bị kill sẽ được Nginx lập tức chuyển hướng sang container khác trong vòng < 10ms.
- Log tiếp tục hiển thị luân phiên giữa 2 container còn sống.

---

### Kịch bản 4: Kiểm tra Dynamic Scale-out (Nhận diện Replica mới không cần reload Nginx)
> **Mục tiêu**: Kiểm tra DNS TTL 1s của Nginx.

**Bước 4.1**: Đang chạy 2 container, thực hiện scale lên 4 container:
```powershell
docker compose -p challenge-2-system-design up -d --scale status-service=4
```

**Bước 4.2**: Đợi 5 giây (để container start và DNS TTL 1s của Nginx cập nhật), sau đó gửi 8 request:
```powershell
1..8 | ForEach-Object { (Invoke-RestMethod -Uri "http://localhost:8080/api/status").servedBy }
```

**Kết quả kỳ vọng**:
- Bạn sẽ thấy xuất hiện cả 4 Container ID khác nhau mà không cần chạy lệnh `nginx -s reload` hay khởi động lại Nginx.

---

### Kịch bản 5: Kiểm tra Per-Node Metrics & Uptime
> **Mục tiêu**: Kiểm tra tính độc lập về bộ nhớ và bộ đếm request trên từng replica.

**Bước 5.1**: Gửi request đến `/api/metrics`:
```powershell
1..6 | ForEach-Object { 
    $m = Invoke-RestMethod -Uri "http://localhost:8080/api/metrics"
    [PSCustomObject]@{
        ServedBy = $m.servedBy
        Requests = $m.requestCount
        MemoryMB = $m.memoryUsageMB
        UptimeSec = $m.uptimeSeconds
    }
} | Format-Table -AutoSize
```

**Kết quả kỳ vọng**:
- Bảng hiển thị thông số `ServedBy`, `Requests`, `MemoryMB`, `UptimeSec` phân bố độc lập trên từng instance.

---

## 4. Bảng tổng kết kết quả kiểm thử (Test Matrix)

| Test Case | Kịch bản | Kỳ vọng (Expected Result) | Đạt chuẩn (Pass Criteria) |
|---|---|---|---|
| **TC-01** | Round-Robin Load Balance | Request được phân phối đều qua tất cả các container | `servedBy` xoay vòng đều qua các container ID |
| **TC-02** | Horizontal Scaling Throughput | Tăng scale (1 $\rightarrow$ 3 $\rightarrow$ 5) giúp tăng RPS | RPS tăng tỷ lệ thuận với số lượng replica |
| **TC-03** | Tail Latency Optimization | p95/p99 giảm khi tăng replica đối với `/api/heavy` | p99 giảm từ ~170ms (scale 1) xuống ~100ms (scale 5) |
| **TC-04** | Zero-Downtime Failover | `docker kill` 1 replica giữa chừng | $0\%$ Error rate (Không có lỗi 502/504) |
| **TC-05** | Dynamic DNS Re-resolution | Scale up/down không cần restart Nginx | Nginx tự nhận diện IP mới trong vòng $\le 1\text{s}$ |