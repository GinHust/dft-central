# Thêm máy Ubuntu mới vào DFT Console

Tài liệu này dành cho **máy Ubuntu chưa cài JobMonitor**. Máy mới sẽ có web monitor riêng, cung cấp số liệu và tác vụ cho DFT Console, và có danh sách thiết bị được cấp quyền riêng. PC và truong hiện tại vẫn hoạt động độc lập.

> **Giới hạn của bộ cài hiện có:** `dft-monitor-update.pyz` chỉ nâng cấp một `monitor.py` tương thích đã tồn tại. Nó **không** cài monitor từ Ubuntu trống. Cần chuyển hai tệp mã nguồn `monitor.py` và `central_auto.py` từ một máy đang hoạt động, rồi kiểm tra các đường dẫn gắn với máy nguồn. Không chuyển cơ sở dữ liệu, khóa, lịch sử hoặc tệp cấu hình quyền từ máy cũ.

Các ví dụ dùng ID `ubuntu3`, tài khoản Ubuntu `dft` và URL `https://ubuntu3.tail9fca90.ts.net`. Thay cả ba giá trị bằng thông tin thực tế của máy mới. ID chỉ gồm chữ thường, số, `_` hoặc `-`; sau khi cấp quyền cho thiết bị, không đổi ID đó.

## 1. Chuẩn bị Ubuntu

Đăng nhập bằng **chính tài khoản sẽ chạy tính toán và monitor**. Monitor đọc tiến trình của tài khoản này và hàng đợi TSP của tài khoản này; nếu chạy monitor bằng tài khoản khác, danh sách có thể thiếu tác vụ.

```bash
sudo apt update
sudo apt install python3 python3-venv python3-pip curl procps task-spooler openssh-client
mkdir -p "$HOME/JobMonitor"
python3 -m venv "$HOME/JobMonitor/.venv"
"$HOME/JobMonitor/.venv/bin/python" -m pip install --upgrade pip
"$HOME/JobMonitor/.venv/bin/python" -m pip install pywebpush requests cryptography
command -v tsp
```

Open MPI, Quantum ESPRESSO và các chương trình khoa học khác chỉ cần cài nếu máy này thực sự chạy chúng. Cài đặt chúng theo phiên bản và cấu hình phần cứng của máy; không cần để monitor khởi động. Nếu dùng TSP, cấu hình số tác vụ đồng thời phù hợp với máy, ví dụ `tsp -S 1` cho một vị trí chạy.

## 2. Lấy mã monitor, không lấy dữ liệu của máy cũ

Khi máy nguồn cho phép SSH **và Ubuntu mới đã truy cập được máy đó qua LAN hoặc tailnet**, chạy trên Ubuntu mới. Thay `DIA_CHI_PC` bằng địa chỉ LAN có thể truy cập hoặc cài Tailscale cho Ubuntu mới trước và dùng tên máy trong tailnet:

```bash
scp pc@DIA_CHI_PC:/home/pc/JobMonitor/monitor.py "$HOME/JobMonitor/monitor.py"
scp pc@DIA_CHI_PC:/home/pc/JobMonitor/central_auto.py "$HOME/JobMonitor/central_auto.py"
```

Nếu SSH không mở, chuyển **chỉ hai tệp trên** bằng cách truyền tệp tin cậy khác. Nếu monitor nguồn nhập một module `dft_console_auto_*.py` thay vì `central_auto.py`, cần chuyển đúng module mà dòng `from ... import install` trong `monitor.py` chỉ ra. Có thể kiểm tra bằng:

```bash
grep -nE '^from (central_auto|dft_console_auto_[0-9]+) import install' "$HOME/JobMonitor/monitor.py"
ls -l "$HOME/JobMonitor/"*.py
```

Không sao chép các tệp/thư mục như `.central-browsers`, `.central-preferences`, `.central-process-history`, `.central-admin.json`, `.central-token`, `.central-users.json`, khóa Web Push, cơ sở dữ liệu TSP hoặc bản sao lưu của máy nguồn. Máy mới phải tự tạo trạng thái và quyền của mình.

Monitor PC hiện có một số chuỗi `/home/pc` dùng để rút gọn đường dẫn hiển thị. Nếu lấy mã từ PC, kiểm tra và đổi chúng thành thư mục home của tài khoản mới **trước khi chạy**:

```bash
grep -nE '/home/(pc|truong)|tail9fca90|CENTRAL_ORIGIN|DFT_PUBLIC_URL' "$HOME/JobMonitor/monitor.py" | head -n 50
```

Chỉ sửa đường dẫn hiển thị và giá trị mặc định gắn với máy cũ; giữ `CENTRAL_ORIGIN = 'https://ginhust.github.io'`. Mã không được chứa URL PC/truong làm địa chỉ công khai mặc định của máy mới. Bước 4 sẽ đặt `DFT_PUBLIC_URL` đúng cho tiến trình chạy thật.

Kiểm tra cú pháp trước khi cập nhật:

```bash
"$HOME/JobMonitor/.venv/bin/python" -m py_compile "$HOME/JobMonitor/monitor.py" "$HOME/JobMonitor/central_auto.py"
```

## 3. Cập nhật API Console và khởi tạo admin trên máy mới

Tải gói v26.42 được phát hành cùng Console và chạy trên **bản sao** `monitor.py` ở máy mới:

```bash
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.48'
python3 dft-monitor-update.pyz \
  --file "$HOME/JobMonitor/monitor.py" \
  --admin-email 'linhnh.pt@gmail.com' \
  --control-link ubuntu3
```

Email ở ví dụ là email admin đã dùng cho Console hiện tại. Nếu admin thực tế đã đổi, nhập email admin đang dùng. Lệnh có thể in một liên kết khởi tạo riêng **hết hạn sau 10 phút**; chưa cần dùng ngay. Giữ kín liên kết đó. Sau khi máy xuất hiện trong Console, có thể tạo liên kết mới bằng cùng gói, bỏ `--admin-email`:

```bash
python3 dft-monitor-update.pyz --file "$HOME/JobMonitor/monitor.py" --control-link ubuntu3
```

Nếu mã nguồn báo thiếu `DFT_CENTRAL_V2`, tệp đã chuyển chưa phải monitor tương thích. Nếu báo thiếu `central_auto.py` hoặc `dft_console_auto_*.py`, chuyển đúng module cạnh `monitor.py`. Đừng chạy `connect.py` hoặc `upgrade.py` mù trên mã nguồn khác: hai script đó kiểm tra các điểm chèn rất cụ thể và có thể không hỗ trợ monitor mới.

## 4. Chạy monitor bền vững bằng systemd

Thay `dft` và URL ví dụ trong đơn vị dịch vụ dưới đây. Dùng **đường dẫn tuyệt đối** để dễ kiểm tra. Tệp phải thuộc tài khoản đang đăng nhập.

```bash
mkdir -p "$HOME/.config/systemd/user"
cat > "$HOME/.config/systemd/user/qe-monitor.service" <<'EOF'
[Unit]
Description=DFT Job Monitor
After=network-online.target

[Service]
WorkingDirectory=/home/dft/JobMonitor
Environment=DFT_PUBLIC_URL=https://ubuntu3.tail9fca90.ts.net
ExecStart=/home/dft/JobMonitor/.venv/bin/python -u /home/dft/JobMonitor/monitor.py
Restart=always
RestartSec=2

[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now qe-monitor.service
sudo loginctl enable-linger "$USER"
systemctl --user status qe-monitor.service --no-pager
curl -fsS http://127.0.0.1:8080/api/version
```

Monitor phải lắng nghe trên `127.0.0.1:8080`, không mở cổng 8080 ra mạng LAN. Nếu lệnh `curl` lỗi, xem `journalctl --user -u qe-monitor.service -n 80 --no-pager` trước khi tiếp tục. `enable-linger` giữ dịch vụ user chạy sau khi đăng xuất.

## 5. Cho thiết bị khác truy cập qua HTTPS

Hai máy hiện dùng tên `*.tail9fca90.ts.net`. Để iPhone/iPad không phải cài Tailscale, **máy Ubuntu chủ** phải gia nhập cùng tailnet và dùng Funnel:

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
tailscale status
tailscale funnel --bg http://127.0.0.1:8080
tailscale funnel status
```

Nếu Ubuntu hỏi cho phép Funnel, hoàn thành bước đó bằng tài khoản quản trị tailnet. Ghi lại **chính xác URL HTTPS** từ `tailscale funnel status`, không tự đoán hostname. Kiểm tra từ một thiết bị khác bằng cách mở URL và `/api/version`. Funnel là địa chỉ **công khai trên Internet**; quyền cấp thiết bị trong Console không tự bảo vệ mọi nút điều khiển của web monitor gốc. Kiểm tra chính sách truy cập web gốc trước khi bật Funnel. Nếu chỉ cho máy trong tailnet truy cập, dùng Tailscale Serve thay Funnel, nhưng khi đó iPhone/iPad cần Tailscale.

Tài liệu lệnh hiện hành: [Tailscale trên Linux](https://tailscale.com/docs/install/linux), [Funnel CLI](https://tailscale.com/docs/reference/tailscale-cli/funnel).

## 6. Thêm máy vào GitHub Pages

Trong `hosts.js` của repo DFT Console, thêm phần tử thứ ba vào `globalThis.DFTHosts`:

```js
{id: 'ubuntu3', name: 'Ubuntu 3', url: 'https://ubuntu3.tail9fca90.ts.net', webMode: 'direct'}
```

Dùng URL ở bước 5. Không thêm dấu `/api`, đường dẫn khác, token hoặc mã quyền vào `url`. Triển khai `hosts.js` cùng bản Console trên GitHub Pages theo quy trình phát hành của repo, rồi tải lại Console. Tab của máy mới và các bộ lọc được tạo từ danh sách host. Giữ nguyên ID `pc` và `truong`.

Kiểm tra trang Tổng quan có máy mới, tên máy mở web gốc, và khi máy mới ngoại tuyến thì PC/truong vẫn có dữ liệu. Nếu tab không xuất hiện, kiểm tra bản `hosts.js` mà trình duyệt đang tải và cache của service worker.

## 7. Kích hoạt quyền trên thiết bị

Máy mới có kho quyền riêng. Quyền của trình duyệt đối với PC/truong **không tự tạo** quyền với `ubuntu3`.

1. Sau khi `hosts.js` đã lên web, trên Ubuntu mới chạy lại lệnh ở cuối bước 3 với `--control-link ubuntu3` để lấy liên kết khởi tạo còn hiệu lực.
2. Mở liên kết đó trên đúng trình duyệt/ứng dụng mà bạn dùng làm admin. Không gửi liên kết vào nơi công khai.
3. Trong **Cài đặt → Cấp quyền** của Console, chọn máy mới hoặc **Toàn hệ thống** để tạo mã 6 số cho thiết bị khác. Mã này dùng một lần và hết hạn sau **2 phút**; người nhận nhập mã trong chính Safari/Chrome hoặc ứng dụng Màn hình chính mà họ sẽ sử dụng.
4. Kiểm tra quyền đọc, điều khiển, thông báo và chức năng thu hồi trên máy mới. Nếu mã chỉ cấp cho `ubuntu3`, thiết bị đó không vì thế nhận quyền trên PC/truong.

Liên kết **khởi tạo admin** ở bước 1 và mã **6 số cấp cho thiết bị** ở bước 3 là hai cơ chế khác nhau. Không cần tạo admin mới cho PC/truong.

## 8. Kiểm tra hoàn tất và cập nhật về sau

- Trên Ubuntu: `systemctl --user is-active qe-monitor.service` trả `active`; API nội bộ trả phiên bản; `tailscale funnel status` cho đúng URL.
- Trên Console: máy mới có số liệu CPU/RAM/đĩa, có tác vụ TSP hoặc lệnh terminal đang chạy; chọn máy mới trong Tác vụ, Hàng đợi, Lịch sử, MPI và Thông báo. Một lệnh terminal là một dòng đại diện; tiến trình con của Python không tạo thêm hàng tác vụ riêng.
- Trên thiết bị đã cấp quyền: thao tác một lệnh thử trên **đúng máy mới**, xác nhận trạng thái được cập nhật trên desktop và điện thoại. Không dùng tác vụ tính toán thật để thử nút dừng/xóa.
- Tắt hoặc ngắt mạng máy mới tạm thời: Console phải đánh dấu riêng máy đó ngoại tuyến; PC/truong vẫn hoạt động.

Lần sau cập nhật Console chỉ cần phát hành mã GitHub Pages. Lần sau cập nhật **monitor**, chạy gói `dft-monitor-update.pyz` trên **từng máy**, với đường dẫn `--file` của máy ấy, sau đó kiểm tra hoặc khởi động lại dịch vụ. Không sao chép cơ sở dữ liệu thiết bị từ máy này sang máy khác.

**Chưa phải bộ cài tự động:** Các bước chuyển mã, rà đường dẫn máy nguồn và thiết lập web gốc cần kiểm tra thủ công. Không nên coi hướng dẫn này là lệnh một dòng có thể chạy nguyên xi trên mọi Ubuntu.
