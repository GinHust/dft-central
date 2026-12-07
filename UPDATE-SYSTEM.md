# Cập nhật toàn bộ DFT Console

Giao diện chung v26.40 được triển khai tự động từ nhánh `main` của GitHub Pages. Monitor trên PC và truong chạy trên hai máy riêng, nên mỗi máy cần cài gói cập nhật một lần bằng tài khoản đang chạy monitor. Gói cài giữ cấu hình, cơ sở dữ liệu thiết bị, thông báo và hàng đợi TSP; monitor đang chạy tự nạp lại khi tệp nguồn đổi.

## PC

Mở Terminal trên PC bằng tài khoản `pc`:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.40'
python3 dft-monitor-update.pyz --file /home/pc/JobMonitor/monitor.py
curl -fsS http://127.0.0.1:8080/ | grep -q 'central-process-history' && echo 'PC: đã có nút xóa lịch sử ngoài TSP'
```

## truong

Mở Terminal trên truong bằng tài khoản `truong`:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.40'
python3 dft-monitor-update.pyz --file /home/truong/JobMonitor/monitor.py
curl -fsS http://127.0.0.1:8080/ | grep -q 'central-process-history' && echo 'truong: đã có nút xóa lịch sử ngoài TSP'
```

Nếu dòng xác nhận cuối không hiện sau vài giây, khởi động lại dịch vụ monitor bằng `systemctl --user restart TÊN_DỊCH_VỤ.service`. Có thể xem tên dịch vụ với `systemctl --user list-units --type=service --all | grep -Ei 'monitor|dft|qe'`. Trên PC, dịch vụ trước đây là `qe-monitor.service`.

Sau khi hai monitor đã cập nhật, mở lại [DFT Console](https://ginhust.github.io/dft-central/?release=26.40). Trong **Lịch sử tính toán**, chọn PC hoặc truong để xóa từng bản ghi hoặc dùng **Xóa lịch sử** cho máy đó. Trên web gốc, tác vụ ngoài TSP đã kết thúc có nút **Xóa** và thanh tác vụ có biểu tượng xóa toàn bộ lịch sử ngoài TSP. Thao tác chỉ xóa bản ghi lịch sử của máy tương ứng; tiến trình đang chạy và tệp tính toán vẫn được giữ.
