# Challenge 2 — Đo lường p95/p99, Scale Throughput & Xử lý Zero-Downtime Failover

## 1. Mô tả (Description)
Bài toán Medium (100 điểm) chứng minh 2 khái niệm cốt lõi của System Design:
1. **Horizontal Scaling**: Tăng replica giúp tăng Throughput (RPS) và giảm độ trễ đuôi (p95/p99) của hệ thống dưới tải nặng (CPU-bound task).
2. **Zero-Downtime Failover**: Khi một node đột ngột chết, Nginx tự động phát hiện và dồn traffic sang node khác mà client không hề bị gián đoạn hay nhận lỗi 502/504.

### Các endpoint cung cấp:
| Endpoint | Mô tả |
|---|---|
| `GET /api/heavy?load=1000000` | Thực hiện tính toán CPU-bound (`Math.sqrt * Math.atan`). Trả về `{ servedBy, duration, iterations, result }`. Thời gian xử lý khoảng ~15-50ms tuỳ CPU host. |
| `GET /api/status` | Health check thông thường. |
| `GET /api/metrics` | Trả về thông tin uptime và memory usage per node. |

---

## 2. Cách chạy (Getting Started)

### Yêu cầu
- Docker & Docker Compose V2
- Node.js & npm (để chạy automation scripts benchmark)

### Khởi chạy hệ thống
```bash
cd challenge-2

# Build image và chạy 1 replica (mặc định)
docker compose -p challenge-2-system-design up -d --build
```

### Chạy các Automation Scripts (Benchmark & Failover)
Dự án đã chuẩn bị sẵn 2 scripts tự động thực hiện và đo lường toàn bộ quy trình:

**1. Test Load & Scaling (Đo p95/p99 vs Throughput)**
```bash
node scripts/benchmark.js
```
Script sẽ tự động chạy load test (với công cụ `autocannon`) ở các mức Scale = 1, 3, 5 replica và xuất ra bảng báo cáo chi tiết.

**2. Test Zero-Downtime Failover**
```bash
node scripts/failover-demo.js
```
Script sẽ tạo 3 replicas, bắn 5 req/s liên tục. Tại giây thứ 5, script tự động `docker kill` 1 container ngẫu nhiên và chứng minh 0% Error Rate.

---

## 3. Báo Cáo Benchmark: Horizontal Scaling 

Khi tăng số lượng Replicas, vì task `/api/heavy` là tác vụ **CPU-bound** làm block Node.js single-thread event loop, Nginx Load Balancer đã phân phát các request mới sang các Replica đang rảnh rỗi. Kết quả là hệ thống phục vụ được số lượng Request lớn hơn rất nhiều với độ trễ thấp.

### Kết quả Load Test bằng `autocannon`
- URL: `http://localhost:8080/api/heavy?load=1000000`
- Connections: 10
- Duration: 10s per scale

| Replicas | Requests/sec (RPS) | p50 (ms) | p90 (ms) | p99 (ms) | Errors |
|:---:|:---:|:---:|:---:|:---:|:---:|
| **1** | 86.90 | 112 | 123 | 171 | 0 |
| **3** | 190.30 | 47 | 93 | 142 | 0 |
| **5** | **253.40** | **33** | **73** | **106** | **0** |

> **Tại sao đo p95/p99 (Tail Latency) thay vì Average (Trung bình)?**
> Average Latency bị nhiễu bởi các request cực kỳ nhanh và không phản ánh trải nghiệm của nhóm người dùng kém may mắn (Slowest 1% - 5%). Việc đo p99 cho thấy 99% request đều phản hồi dưới 106ms (ở scale=5), cải thiện rõ rệt so với 171ms khi chỉ chạy 1 replica.

### Raw Output của Load Testing (Scale 5)
```text
🚀 Starting Benchmark Test Suite...
🔥 Running benchmark for Scale = 5...
✅ Scale 5 result:
   RPS: 253.40 req/s
   p99 Latency: 106 ms
```

---

## 4. Báo Cáo Failover: Zero-Downtime
Chúng ta muốn loại bỏ Single Point of Failure (SPOF). Nếu Nginx Load Balancer tiếp tục đẩy request vào node vừa chết, người dùng sẽ bị lỗi `502 Bad Gateway`. Bằng việc sử dụng tính năng **Active Failover** trong cấu hình Nginx:

```nginx
proxy_next_upstream error timeout invalid_header http_500 http_502 http_503 http_504;
proxy_next_upstream_tries 3;
proxy_connect_timeout 1s; # Detect node chết ngay lập tức
```
Khi TCP connection bị từ chối (Connection Refused do container bị kill), Nginx lập tức bắt exception và thử IP của Node thứ 2, trả về 200 OK thành công cho Client. Client hoàn toàn không hề nhận ra sự kiện sập nguồn ở phía Backend.

### Nhật ký Failover Timeline (Log thực tế)
```text
[T+4.8s] Status: 200 | Latency: 6ms | Node: 89e57cc78e4e
[T+5.0s] Status: 200 | Latency: 5ms | Node: 4b47654e287d

====================================================
💥 ASSASSINATION TRIGGERED: Killing one container...
====================================================

[T+5.4s] 💀 KILLED CONTAINER: 89e57cc78e4e
[T+5.4s] Status: 200 | Latency: 5ms | Node: f640a8e96bc2
[T+5.6s] Status: 200 | Latency: 5ms | Node: 4b47654e287d
[T+5.8s] Status: 200 | Latency: 3ms | Node: f640a8e96bc2
...
====================================================
🛑 FAILOVER TEST COMPLETED
====================================================
Total Requests: 95
Total Errors (502/504): 0
✅ SUCCESS: 100% Availability! Zero Downtime achieved during failover.
```
