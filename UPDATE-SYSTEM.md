# Cập nhật toàn bộ DFT Console

## Sắp xếp job mới trước job đang Hold

Job Hold vẫn ở trong TSP. Sau khi nộp job mới, dùng **Lên** hoặc **Hoán đổi** trong Console, hoặc kéo hàng trên web riêng, để đưa job mới lên trước job Hold. Nếu chốt Hold đang chạy, monitor tạo chốt thay thế trước job Hold, sắp xếp job mới rồi mới nhả chốt cũ. Job mới chạy khi slot trống; job Hold tiếp tục chờ cho tới khi bấm **Tiếp tục**. Các job khác giữ nguyên thứ tự tương đối. Monitor xác minh thứ tự TSP trước mỗi lần đổi; nếu có tác vụ khác thay đổi hàng đợi đồng thời, hãy tải lại rồi thử tiếp.

Cần cập nhật monitor trên máy có chức năng Hold (PC hoặc truong) bằng gói bên dưới. Chỉ cập nhật web chung sẽ chưa thay đổi được hàng đợi TSP trên máy.

## Chỉ máy truong: tự cập nhật monitor và khởi động lại từ web

Máy `truong` có thể tự kiểm tra gói monitor từ DFT Console mỗi 15 phút. Khi có bản mới, nó cài bản mới và nạp lại **tiến trình monitor**; việc này không phải lệnh khởi động lại cả máy. PC không bật chế độ này. Cần kích hoạt một lần trên `truong` bằng tài khoản `truong`:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz'
python3 dft-monitor-update.pyz --file /home/truong/JobMonitor/monitor.py --auto-update
```

Sau đó nạp lại monitor đang chạy trên `truong` **một lần** để mã mới bắt đầu kiểm tra tự động. Trước đây `truong` không có `qe-monitor.service`, vì vậy phải dùng đúng cách máy này hiện khởi chạy monitor. Việc nạp lại monitor không dừng các job TSP đang chạy. Có thể xem lỗi tự cập nhật trong đầu ra/log của tiến trình monitor. Xóa tệp `/home/truong/JobMonitor/.dft-console-auto-update` rồi nạp lại monitor để tắt chế độ này.

Nút **Khởi động lại truong** trên Console là chức năng riêng: nó đưa lệnh reboot vào cuối hàng đợi TSP của `truong`. Để lệnh chạy khi đến lượt, cần cấp quyền một lần trên `truong` bằng `sudo visudo -f /etc/sudoers.d/dft-reboot`, thêm dòng sau nếu `command -v systemctl` trả `/usr/bin/systemctl`:

```text
truong ALL=(root) NOPASSWD: /usr/bin/systemctl reboot
```

Kiểm tra quyền mà không khởi động máy: `sudo -n -l /usr/bin/systemctl reboot`. Không cần cập nhật hay cấp quyền reboot trên PC nếu chỉ điều khiển `truong`.

## Khởi động lại từ web (v26.68)

Trong **Hàng đợi (TSP)**, mỗi máy có nút **Khởi động lại PC/truong**. Chỉ thiết bị đã được cấp quyền điều khiển mới nạp được lệnh. Sau khi xác nhận, monitor của đúng máy thêm một lệnh cố định vào cuối hàng đợi một slot. Khi đến lượt, còn 15 giây để hủy lệnh trước lúc máy khởi động lại. Không nạp thêm job sau lệnh này vì hàng đợi sẽ bị ngắt khi máy khởi động lại. Máy đã treo đến mức không nhận HTTP/TSP thì nút web không thể cứu được; trường hợp đó cần watchdog ngoài hệ thống này.

Cập nhật monitor trên **cả PC và truong** bằng gói v26.68 rồi khởi động lại đúng dịch vụ monitor (xem ví dụ lệnh ở phần dưới). Trên mỗi máy cần cấp quyền một lần cho tài khoản chạy monitor: kiểm tra `command -v systemctl`, sau đó `sudo visudo -f /etc/sudoers.d/dft-reboot`. Nếu đường dẫn là `/usr/bin/systemctl`, dùng dòng tương ứng:

```text
pc ALL=(root) NOPASSWD: /usr/bin/systemctl reboot
truong ALL=(root) NOPASSWD: /usr/bin/systemctl reboot
```

Mỗi máy chỉ cần dòng của tài khoản đang chạy monitor trên chính máy đó. Kiểm tra quyền mà không khởi động lại bằng `sudo -n -l /usr/bin/systemctl reboot`; nút web cũng kiểm tra quyền này trước khi nạp. Nếu đường dẫn `systemctl` khác, dùng đúng đường dẫn thực tế trong cả quy tắc và lệnh kiểm tra. Không kiểm thử bằng cách chạy trực tiếp `sudo systemctl reboot` trên máy đang tính toán.

Gói monitor:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.68'
python3 dft-monitor-update.pyz --file /home/pc/JobMonitor/monitor.py
systemctl --user restart qe-monitor.service
```

Trên truong, thay đường dẫn monitor thành `/home/truong/JobMonitor/monitor.py` và khởi động lại đúng dịch vụ đang chạy monitor; không mặc định tên dịch vụ là `qe-monitor.service` trên máy này.

## Loại trừ AutoWiFi trên PC (monitor v26.66)

AutoWiFi chạy nền bằng Python không còn được tính là tác vụ submit ngoài TSP, lưu vào lịch sử hay giữ hàng đợi TSP. Monitor tự giải phóng chốt `DFT-MANUAL-GATE` đang chờ khi không còn lệnh thủ công và dọn những chốt nội bộ đã hoàn tất. Các job TSP thật không bị xóa hoặc dừng.

Trên **PC** chạy:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.66'
python3 dft-monitor-update.pyz --file /home/pc/JobMonitor/monitor.py
systemctl --user restart qe-monitor.service
tsp -l
```

Sau khi monitor khởi động lại, chốt nội bộ `#182` trong danh sách người dùng cung cấp sẽ được tháo nếu AutoWiFi là tiến trình nền duy nhất bị nhận nhầm. Nếu còn lệnh Python/MPI thủ công khác đang chạy, chốt vẫn giữ hàng đợi theo đúng cơ chế bảo vệ job. Bản này chỉ cập nhật monitor trên PC; trang Console không đổi.

## Màu trạng thái thống nhất (v26.65)

Console và web gốc PC/truong dùng chung: **đang chạy đỏ, đang chờ vàng, hoàn thành xanh lá, lỗi tím**. Console được cập nhật qua GitHub Pages. Hai web gốc dùng monitor riêng nên cần nạp gói v26.65 trên từng máy. Gói chỉ đổi lớp hiển thị trạng thái và font; tác vụ đang chạy, dữ liệu và điều khiển TSP được giữ nguyên.

PC:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.65'
python3 dft-monitor-update.pyz --file /home/pc/JobMonitor/monitor.py
```

truong:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.65'
python3 dft-monitor-update.pyz --file /home/truong/JobMonitor/monitor.py
```

Sau khi cài, tải lại web gốc của từng máy. Nếu màu chưa đổi, khởi động lại đúng dịch vụ monitor đang dùng rồi tải lại. PC trước đây dùng `qe-monitor.service`; trên truong xem tên dịch vụ bằng `systemctl --user list-units --type=service --all | grep -Ei 'monitor|dft|qe'`.

## Điều khiển lệnh ngoài TSP (v26.56)

Web gốc dùng cùng icon dừng, xóa và chạy lại cho lệnh ngoài TSP. Lệnh đã kết thúc được nộp lại qua TSP nên job mới dùng được tạm giữ và sắp xếp. Cập nhật monitor trên PC và truong; GitHub Pages không tự thay mã đang chạy trên hai máy.

## Xóa chung trên web gốc (v26.55)

Bảng tác vụ web gốc dùng lại bố cục và thứ tự cũ. Ô chọn và nút xóa sẵn có xử lý cả job TSP và lệnh ngoài TSP, với xác nhận riêng khi cần dừng lệnh đang chạy. Cập nhật monitor trên PC và truong; GitHub Pages không tự thay mã đang chạy trên hai máy.

## Đồng bộ tiến trình MPI (v26.50)

Console nhận danh sách MPI từ luồng dữ liệu tác vụ được chia sẻ hoặc API quản lý của từng máy. Monitor gắn `mpirun` chạy bên trong Python vào lệnh terminal gốc, đồng thời báo rõ khi script có MPI đang chạy nhưng chưa thấy launcher. Số ranks chỉ hiện khi đọc được từ lệnh MPI thực. Cài gói v26.50 trên cả PC và truong; việc cập nhật GitHub Pages không tự thay monitor trên hai máy.

## Nút Home và đường dẫn đang chạy (v26.49)

Console và web gốc PC/truong có nút Home cạnh chuông thông báo. Trên web gốc, nút mở Tổng quan của DFT Console. Thẻ tác vụ đang thực thi chỉ hiện đường dẫn thư mục, lược bỏ tiền tố `/home/<tên người dùng>/` và không hiện dòng lệnh ngoài TSP. Gói monitor v26.49 tự kích hoạt cơ chế nạp lại mã nguồn của monitor khi cài; nếu máy không tự nạp, xác định đúng tiến trình phục vụ cổng 8080 trước khi khởi động lại.

## Lệnh ngoài TSP trên thẻ tác vụ đang chạy (v26.48)

Web gốc PC và truong lấy lệnh ngoài TSP đang chạy từ cùng nguồn với bảng tác vụ, rồi hiển thị thư mục trên thẻ **Tác vụ đang được thực thi**. Từ v26.49, lệnh chỉ hiện trong bảng tác vụ. Khi không còn tiến trình, thẻ trở lại trạng thái trống; nếu TSP và terminal cùng chạy, các mục được hiển thị riêng. Cài gói v26.48 và khởi động lại đúng tiến trình monitor trên từng máy. GitHub Pages không tự khởi động lại monitor ở PC hoặc truong.

## Hàng đợi chung và nút Tổng quan (v26.47)

Console hiển thị chung lệnh ngoài TSP đang chạy và job TSP trong tab **Hàng đợi**. Trên web gốc, các lệnh ngoài TSP nằm cùng bảng, có nhãn nguồn, được lọc và phân trang cùng các job khác. Chúng không nhận nút điều khiển TSP. Nút **Đang chạy** và **Đang chờ** trên Tổng quan cùng dùng cách bấm mở danh sách trong Console. Cài gói v26.47 và khởi động lại monitor trên **cả hai máy** theo lệnh bên dưới; việc cập nhật GitHub Pages không tự thay tiến trình monitor đang chạy.

## Khôi phục hoán đổi TSP và đọc lệnh ngoài TSP (v26.46)

Cài gói mới trên **cả PC và truong** bằng các lệnh bên dưới. Bản này sửa danh sách ID dùng để hoán đổi: chốt chờ nội bộ không còn khiến thao tác đổi thứ tự job TSP thật bị báo hàng đợi đã thay đổi. Lệnh submit trực tiếp ở terminal hiện trong mục **Lệnh submit ngoài TSP** đang mở trên web gốc và vẫn được Console đọc cùng lịch sử MPI ngoài TSP. Tác vụ ngoài TSP chỉ đọc và xóa lịch sử; các thao tác giữ, chạy lại, sắp xếp chỉ áp dụng cho job TSP.

## Đồng hồ dung lượng và nhiệt độ (v26.45)

Gói monitor mới cập nhật web gốc PC và truong: nhãn **Dung lượng** cùng số đã dùng/tổng, phần trăm ổ đĩa đã dùng và thang nhiệt CPU **0–100 °C**. API bổ sung `used_bytes` từ số block hệ thống tệp đã sử dụng. Dùng các lệnh cài trên PC/truong ở phần ngay bên dưới với URL v26.47 rồi khởi động lại dịch vụ monitor. Các chức năng TSP và chốt chờ v26.44 được giữ nguyên.

## Chặn TSP chạy chồng lệnh terminal (v26.44)

Cập nhật monitor trên **cả PC và truong**. Bản này giữ nguyên dữ liệu, API và nút điều khiển TSP. Monitor nhận diện lệnh Python/MPI chạy ngoài TSP, thêm chốt chờ vào TSP khi máy bận, đưa chốt lên trước các job đang chờ và giải phóng sau khi lệnh thủ công kết thúc. Hàng đợi được đặt về **một slot**.

PC:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.56'
python3 dft-monitor-update.pyz --file /home/pc/JobMonitor/monitor.py
systemctl --user restart qe-monitor.service
```

truong:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.56'
python3 dft-monitor-update.pyz --file /home/truong/JobMonitor/monitor.py
systemctl --user list-units --type=service --all | grep -Ei 'monitor|dft|qe'
```

Trên truong, khởi động lại đúng dịch vụ vừa tìm bằng `systemctl --user restart TÊN_DỊCH_VỤ.service`. Kiểm tra `tsp`: khi có lệnh thủ công đang chạy, job TSP mới phải hiện `queued`; khi lệnh thủ công xong, job được chạy theo thứ tự. Có thể xem lỗi của chốt bằng `journalctl --user -u TÊN_DỊCH_VỤ.service -b --no-pager | grep 'TSP manual guard'`. Chốt TSP không can thiệp vào job đã chạy trước đó. Nếu nạp lệnh thủ công sau khi job TSP đã bắt đầu, hai lệnh có thể vẫn chạy song song; muốn tránh tuyệt đối, hãy nạp cả hai qua TSP.

## Khôi phục điều khiển TSP trên web từng máy (v26.42)

Bản 26.42 trả `/api/status` và bảng tác vụ của web PC/truong về dữ liệu TSP gốc. Lệnh submit ngoài TSP hiển thị trong mục riêng ở cuối bảng ở v26.42, sau đó được gộp vào cùng bảng từ v26.47; chức năng xóa lịch sử ngoài TSP vẫn có. Console vẫn đọc và quản lý cả hai nguồn dữ liệu. Chạy trên **cả PC và truong** bằng tài khoản sở hữu monitor; gói cập nhật giữ nguyên hàng đợi, lịch sử, cài đặt và quyền thiết bị.

PC:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.56'
python3 dft-monitor-update.pyz --file /home/pc/JobMonitor/monitor.py
systemctl --user restart qe-monitor.service
```

truong:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.56'
python3 dft-monitor-update.pyz --file /home/truong/JobMonitor/monitor.py
systemctl --user list-units --type=service --all | grep -Ei 'monitor|dft|qe'
```

Trên truong, khởi động lại đúng dịch vụ monitor trong kết quả dòng cuối bằng `systemctl --user restart TÊN_DỊCH_VỤ.service`. Sau đó mở web gốc của từng máy, kiểm tra một tác vụ TSP có nút tạm giữ/chạy lại/đổi thứ tự đúng trạng thái và hàng có nhãn **Ngoài TSP** nằm trong cùng bảng. Không thử nút dừng/xóa trên tác vụ tính toán thật.

Giao diện chung v26.40 được triển khai tự động từ nhánh `main` của GitHub Pages. Monitor trên PC và truong chạy trên hai máy riêng, nên mỗi máy cần cài gói cập nhật một lần bằng tài khoản đang chạy monitor. Gói cài giữ cấu hình, cơ sở dữ liệu thiết bị, thông báo và hàng đợi TSP; monitor đang chạy tự nạp lại khi tệp nguồn đổi.

## PC

Mở Terminal trên PC bằng tài khoản `pc`:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.56'
python3 dft-monitor-update.pyz --file /home/pc/JobMonitor/monitor.py
curl -fsS http://127.0.0.1:8080/ | grep -q 'central-process-history' && echo 'PC: đã có nút xóa lịch sử ngoài TSP'
```

## truong

Mở Terminal trên truong bằng tài khoản `truong`:

```sh
cd "$(mktemp -d)"
curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.56'
python3 dft-monitor-update.pyz --file /home/truong/JobMonitor/monitor.py
curl -fsS http://127.0.0.1:8080/ | grep -q 'central-process-history' && echo 'truong: đã có nút xóa lịch sử ngoài TSP'
```

Nếu dòng xác nhận cuối không hiện sau vài giây, khởi động lại dịch vụ monitor bằng `systemctl --user restart TÊN_DỊCH_VỤ.service`. Có thể xem tên dịch vụ với `systemctl --user list-units --type=service --all | grep -Ei 'monitor|dft|qe'`. Trên PC, dịch vụ trước đây là `qe-monitor.service`.

Sau khi hai monitor đã cập nhật, mở lại [DFT Console](https://ginhust.github.io/dft-central/?release=26.40). Trong **Lịch sử tính toán**, chọn PC hoặc truong để xóa từng bản ghi hoặc dùng **Xóa lịch sử** cho máy đó. Trên web gốc, tác vụ ngoài TSP đã kết thúc có nút **Xóa** và thanh tác vụ có biểu tượng xóa toàn bộ lịch sử ngoài TSP. Thao tác chỉ xóa bản ghi lịch sử của máy tương ứng; tiến trình đang chạy và tệp tính toán vẫn được giữ.
