DFT Console v26.13

Chọn tab **PC**, **HP Z840** hoặc tên máy trên thẻ Tổng quan để mở trực tiếp ứng dụng gốc trong cùng cửa sổ. Các lối tắt đã lưu [PC](https://ginhust.github.io/dft-central/?may=pc) và [HP Z840](https://ginhust.github.io/dft-central/?may=truong) cũng chuyển đến ứng dụng tương ứng.

Trên iPad mới, Tổng quan tự đọc số liệu từ hai máy ngay khi mở. Console dùng quyền đã lưu cho từng máy trên thiết bị hiện tại. Nếu máy từ chối quyền đọc, thẻ máy hiển thị trạng thái quyền và mã HTTP. Console thử lại API đó sau khoảng 30 giây hoặc khi quyền thay đổi trong một cửa sổ Console khác. Bạn vẫn có thể chạm tên máy để mở web gốc. Để chỉ dùng các liên kết trực tiếp trên iPad, tắt **Cài đặt → Hiển thị số liệu trực tiếp trên iPad**. Console ghi nhớ lựa chọn này và vẫn tự lấy thông báo từ hai máy khi đang mở. Để mở máy trong cửa sổ ứng dụng, thêm trang của chính máy vào Màn hình chính bằng Safari rồi mở biểu tượng đó.

Khi dùng chế độ số liệu trực tiếp và Console hiển thị trên màn hình, mỗi máy có thể nhận một lượt đọc mới mỗi giây. Kết quả hiển thị ngay khi máy trả lời. Một yêu cầu đang chờ sẽ hoàn tất trước khi máy đó được hỏi tiếp. Khi mất liên lạc, Console giữ bản đọc gần nhất, giãn dần thời gian thử lại đến 15 giây và thử ngay khi thiết bị có mạng hoặc khi mở lại ứng dụng. Thông báo và cài đặt cá nhân được đồng bộ độc lập với số đo.

Khi một API quản lý từ chối thiết bị, Console cung cấp liên kết **Mở ứng dụng gốc** của đúng máy. HP Z840 có manifest standalone riêng và chặn iframe. Nếu muốn mở với cửa sổ độc lập, cài DFT Console qua **Cài ứng dụng** và mở từ biểu tượng. Muốn dùng giao diện gốc của HP Z840 theo cách tương tự thì cài từ chính địa chỉ HP Z840 trên thiết bị đó. Quyết định mở liên kết ngoài phạm vi ứng dụng do hệ điều hành và trình duyệt quản lý.

Trung tâm điều khiển đa máy chủ:

- Quản lý tác vụ, Hàng đợi TSP, Lịch sử tính toán và Tiến trình MPI cùng với Thông báo và Cài đặt có ba phạm vi: Toàn hệ thống, PC và HP Z840. Ở phạm vi tổng hợp, tên máy xuất hiện cạnh mã tác vụ; mỗi lệnh và mỗi lần xóa lịch sử đều nhắm đến một máy cụ thể. Khi chuyển mục, Console giữ máy đang chọn. Nút **Xóa lịch sử** yêu cầu xác nhận tên máy và số bản ghi đã kết thúc. Tệp kết quả vẫn nằm trên máy. Hộp thư chung tiếp tục nhận tin mọi máy khi đang xem một máy riêng.
- Trên Tổng quan, nhấn vào dòng **Đang chạy** để mở ứng dụng gốc của chính máy đó. Nhấn vào số **Đang chờ** để xem hàng đợi của máy trong Console.
- Điều khiển tác vụ tái sử dụng `/api/central-control`: dừng/xóa, giữ, tiếp tục, chạy lại, đổi thứ tự và hoán đổi. MPI được đọc từ `/api/central-detail`; nút dừng MPI điều khiển tác vụ DFT tương ứng, không tự thêm API kill PID chưa có trên máy chủ. Hàng đợi gửi kèm thứ tự dự kiến để giữ nguyên cơ chế kiểm tra xung đột của backend.
- Giao diện riêng của máy dùng địa chỉ HTTPS gốc và chức năng do máy chủ cung cấp. Nút Quay lại của trình duyệt đưa về Console. Console giữ màn hình nhập liệu khi cài bản cập nhật ứng dụng.
- Một máy mất kết nối không chặn kết quả của máy khác. Trang Tổng quan đánh dấu dữ liệu cũ và chỉ cộng số liệu của máy trực tuyến.
- Desktop từ 1101 px sử dụng Grid/Flex với `100dvh`, không cuộn toàn trang. Bảng tác vụ, MPI, danh sách thông báo và vùng nội dung dài có cuộn riêng. Điện thoại/máy tính bảng tiếp tục cuộn trang. Font thống nhất `Arial, "Segoe UI", sans-serif`, bao gồm SVG và hộp thoại xác nhận.

Thêm máy chủ:

Thêm một mục trong `hosts.js` với `id` ổn định, `name`, `url` HTTPS gốc và `image` tùy chọn. Các tab, bộ lọc, tổng số máy và vùng quản lý được sinh từ danh sách này. Máy mới cần API central V2 tương thích và cấu hình Origin giống DFT Console. Không đổi ID máy đã có hoặc đưa token vào file công khai. PC vẫn là nơi lưu cài đặt dùng chung kể cả khi đổi thứ tự danh sách.

Trên GitHub Pages, mỗi máy có bốn đồng hồ kim theo thứ tự CPU, RAM, nhiệt CPU và ổ trống. CPU, RAM và ổ trống dùng thang 0–100%. Nhiệt độ dùng thang 0–120 °C. Số trên mặt đồng hồ được làm tròn, kim dùng giá trị gốc. Dung lượng RAM và đĩa nằm ngay dưới mặt đồng hồ tương ứng. Hai hàng Đang chạy và Đang chờ hiển thị số tác vụ, tên đầu danh sách và cho phép xem danh sách lọc theo máy khi có dữ liệu chi tiết. Máy chưa nhận được mẫu chỉ hiện tên và trạng thái. Phần trăm ổ trống được tính từ `available_bytes / total_bytes × 100`. Nếu thiếu số liệu, đồng hồ hiện dấu gạch và bỏ kim. Số liệu lưu trên thiết bị được đánh dấu khi máy mất kết nối.

Triển khai giao diện:

1. GitHub Pages triển khai thư mục gốc của nhánh `main` tại `GinHust/dft-central`. Phát hành cùng lúc `index.html`, `styles.css`, `hosts.js`, `telemetry.js`, `device-sync.js`, `app.js`, `updates.js` và `sw.js` cùng ảnh, manifest và icon. [Mở DFT Console](https://ginhust.github.io/dft-central/).
2. Sau lần tải bản này đầu tiên, các thiết bị đang mở web kiểm tra bản mới mỗi 60 giây và khi quay lại ứng dụng/có mạng. Service worker chỉ kích hoạt khi tải đủ bộ giao diện; tự tải lại sau khi thao tác API đang chạy hoàn tất. Thiết bị offline tiếp tục dùng bản đã lưu, cập nhật lại khi có mạng. Không có cơ chế tự đẩy thay đổi mã nguồn chưa triển khai từ máy tính này lên GitHub.
3. Khi phát hành bản sau, đổi VERSION trong `sw.js`, phiên bản query của các file trong `index.html` và nhãn phiên bản. Không đặt token hoặc tệp cấu hình máy chủ trong GitHub Pages.

### Kết nối tự động và thông báo trên thiết bị

Gói này cũng áp dụng Arial cho toàn bộ nội dung web gốc mà monitor phục vụ, kể cả các nhãn và bảng có CSS riêng. Trên mỗi máy Ubuntu, đăng nhập bằng tài khoản đang chạy monitor, tải [gói cập nhật monitor](https://ginhust.github.io/dft-central/dft-monitor-update.pyz) rồi chạy trong thư mục chứa tệp:

```sh
python3 dft-monitor-update.pyz
```

Gói tìm tiến trình Python của monitor V2 đang chạy. Trong lần cài đầu, nhập địa chỉ đăng nhập Tailscale mà bạn dùng trên iPad và desktop. Từ lần đó các thiết bị dùng cùng danh tính sẽ tự đọc số liệu và hộp thư qua Tailscale Serve. Trình cài sao lưu monitor trước khi thêm phần mở rộng. Monitor có chức năng theo dõi mã nguồn sẽ tự tải lại. Nếu dịch vụ không có chức năng này, khởi động lại dịch vụ monitor đang dùng. Khi có nhiều monitor, thêm `--file /đường/dẫn/monitor.py --user địa_chỉ_Tailscale` để chọn đúng bản.

Mở **Thông báo → Bật thông báo trên thiết bị** trong DFT Console. Trên iPad hoặc iPhone từ phiên bản 16.4, thêm chính DFT Console vào Màn hình chính rồi mở biểu tượng đó để cấp quyền thông báo của hệ điều hành. Hộp thư hợp nhất vẫn dùng được trong tab trình duyệt khi các nguồn cho phép đọc. PC và HP Z840 giữ khóa gửi Web Push riêng. Mỗi máy gửi sự kiện tới đăng ký của nó thuộc cùng Console. Chạm thông báo sẽ mở hộp thư của máy gửi trong Console. Trạng thái **Đã bật gửi nền** chỉ xuất hiện sau khi monitor đã lưu đăng ký. [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

HP Z840 dùng hai cổng cho cùng monitor ở `127.0.0.1:8080`. Liên kết mở ứng dụng gốc dùng cổng 443. Khi một lượt đọc qua cổng đó bị từ chối hoặc mất kết nối, Console thử xác minh tài khoản qua `/api/central-session` tại cổng 8443 của cùng máy. Sau khi xác minh thành công, số liệu, thông báo và thao tác quản lý dùng kết nối riêng qua Tailscale Serve. Nếu cổng riêng chưa được thiết lập, chạy trên HP Z840:

```sh
sudo tailscale serve --bg --https=8443 http://127.0.0.1:8080
tailscale serve status
```

Trạng thái cần thấy là `:8443 (tailnet only)`. Thiết bị truy cập cần có quyền tới cổng này trong tailnet. [Tailscale Serve và danh tính người dùng](https://tailscale.com/docs/features/tailscale-serve#identity-headers)

#### Duyệt Safari một lần trên HP Z840

Trên HP, chạy gói cập nhật ở trên bằng người dùng đang chạy monitor. Mở Console trên iPad và chọn **Duyệt trình duyệt này** trên thẻ HP hoặc trong Cài đặt. Console hiện mã dùng trong 10 phút. Tại Terminal của HP, chạy lệnh mà Console hiển thị. Ví dụ dưới đây sẽ hỏi mã ngay tại Terminal:

```sh
python3 ~/JobMonitor/central_auto.py approve
```

Safari tự nhận kết quả và dùng địa chỉ HTTPS công khai của HP cho số liệu, thao tác và thông báo. Việc gỡ ứng dụng VPN trên iPad không ảnh hưởng kết nối này. Giữ Funnel trên HP để địa chỉ đó còn truy cập được từ Internet. Quyền gắn với nơi lưu dữ liệu của trình duyệt trên thiết bị. Khi chuyển sang một trình duyệt khác hoặc xóa dữ liệu trang, hãy duyệt lại. Nếu ứng dụng thêm vào Màn hình chính có bộ nhớ riêng, thực hiện bước duyệt trong chính ứng dụng đó.

Người dùng monitor có thể xem các trình duyệt đã duyệt bằng `python3 ~/JobMonitor/central_auto.py list` và thu hồi bằng `python3 ~/JobMonitor/central_auto.py revoke MÃ`. Thông tin xác thực riêng cho từng trình duyệt chỉ đi qua HTTPS tới máy đã cấp quyền. Monitor lưu bản băm và tài khoản trong thư mục `.central-browsers` bên cạnh `monitor.py`. Chỉ duyệt mã hiển thị trên thiết bị bạn đang cầm.

#### Cài từ mã nguồn

1. API máy phải có bản V2 do `connect.py` và `upgrade.py` thiết lập. `CENTRAL_ORIGIN` phải đúng origin GitHub Pages, ví dụ `https://USERNAME.github.io`, không kèm đường dẫn repository.
2. Chuyển `central_auto.py` và `upgrade_auto.py` đến mỗi máy. Chạy bằng tài khoản sở hữu monitor:

   ```sh
   python3 upgrade_auto.py --file /duong-dan/monitor.py --user EMAIL_DANG_NHAP_TAILSCALE
   ```

   Thêm nhiều `--user` nếu cần nhiều người. Script tạo backup `monitor.py.auto-backup` và danh sách cho phép `.central-users.json`. Không nhập hay phát hành token cho thiết bị mới. Token đã lưu từ phiên bản trước vẫn dùng được cho API cũ trong thời gian chuyển đổi.

3. Monitor phải chỉ lắng nghe `127.0.0.1` hoặc `::1`, được proxy bằng Tailscale Serve hiện có; không mở trực tiếp cổng monitor ra LAN. Phần mở rộng từ chối xác thực bằng identity header nếu listener không phải loopback. Thiết bị truy cập cần bật Tailscale và đăng nhập tài khoản có trong allowlist. Thiết bị gắn tag không có user identity; Funnel cũng không có identity này. Xem [Tailscale Serve: identity headers](https://tailscale.com/docs/features/tailscale-serve#identity-headers).
4. Khởi động lại dịch vụ monitor hiện có sau khi kiểm tra cấu hình. Chưa có mã nguồn/dịch vụ thực nên không thể cung cấp chính xác cổng hoặc lệnh restart.
5. Máy PC là nơi lưu cài đặt chung tại `.central-preferences/`, tách theo người dùng Tailscale và origin. Các thiết bị đồng bộ hiển thị ảnh và thu gọn sidebar mỗi 10 giây; chỉ gửi những trường đã thay đổi. Nếu cùng sửa một trường, lần ghi được máy chủ nhận sau cùng thắng. Nếu PC không truy cập được, thay đổi được giữ tại thiết bị để tự gửi lại; dữ liệu TRUONG vẫn được lấy độc lập. Thông báo/tác vụ tiếp tục sử dụng API của từng máy, không đồng bộ token qua cloud.

Nhúng giao diện gốc và Web Push:

`central_auto.py` v26 chỉ điều chỉnh anti-framing ở `/` và `/index.html`, cho phép origin đã cấu hình cùng `'self'`, giữ CSP còn lại và bảo vệ API. HTML gốc dạng chuỗi được bổ sung font Arial trước khi hàm send cũ tính Content-Length; script và nút điều khiển gốc được giữ nguyên. Nếu đã chạy `upgrade_auto.py` trước đây, chỉ cập nhật `central_auto.py` cùng thư mục monitor và khởi động lại dịch vụ; không chạy lại trình cài để ghi đè allowlist/cài đặt. Nếu chưa cài, làm theo các bước nâng cấp ở trên. Bản `connect.py --embed` cũ cũng có thể cho phép iframe nhưng không có phần đồng nhất font của extension mới.

Console đọc, đánh dấu và xóa thông báo qua API của máy sở hữu sự kiện. Khi đường truyền lỗi, hộp thư vẫn hiển thị thông báo đã nhận từ các nguồn còn lại. Nếu monitor chưa hỗ trợ đăng ký gửi nền, Console có thể báo sự kiện mới khi đang mở và có quyền đọc. Trình tạo gói cài đặt là `tools/build_monitor_update.py`.

Kiểm tra:

```sh
python3 -B -m unittest discover -s tests -p test_central_auto.py -v
node tests/browser.cjs
```

Kiểm tra browser cần Playwright và Chrome. Các fixture chỉ nằm trong `tests/` và không gửi lệnh tới máy thật. Các kiểm tra đã thực hiện:

- Quản lý riêng từng máy: dùng ID tác vụ trùng nhau trên hai máy để kiểm tra dừng, giữ/tiếp tục, chạy lại, xóa, lên/xuống hàng đợi, hoán đổi và thông báo gửi đúng host. Kiểm tra hủy hộp thoại, chặn lệnh sai phạm vi, MPI, iframe không mở thêm tab, ngoại tuyến một máy và bổ sung máy thứ ba.
- Bố cục Desktop: toàn bộ phạm vi/màn hình ở 1366×768, 1920×1080 và 2560×1440 không có cuộn trang; 120 tác vụ dài cuộn trong bảng. Ảnh kiểm tra nằm trong `.preview/console-*` và dùng dữ liệu fixture, không phải thông số thật PC/HP Z840.
- Header/font và responsive: kiểm tra Arial cho toàn bộ DOM/SVG, header không tràn và sáu độ rộng từ 320 đến 1440 px, cùng các độ phân giải Desktop nói trên; giữ sidebar trượt trên điện thoại.
- Kết nối/đồng bộ: hai thiết bị, gửi lại sau mất mạng, thông báo lỗi xác thực, cập nhật bản phát hành mới và tải lại offline.
- Python: HTTP server tạm xác nhận danh tính/Origin/loopback, lưu cài đặt tách người dùng, ghép thay đổi, CSP nhúng giới hạn origin, bảo toàn script/Content-Length HTML gốc và trình cài có backup/chặn cài lặp.

Các kiểm tra này không thay thế kiểm tra với `monitor.py`, Tailscale và dữ liệu thực sau khi triển khai lên PC/HP Z840.
