DFT Console v26.4

**Mở ứng dụng** trên thẻ máy đưa người dùng vào màn hình quản lý của DFT Console. Hai liên kết trong phạm vi ứng dụng là [PC](https://ginhust.github.io/dft-central/?may=pc) và [HP Z840](https://ginhust.github.io/dft-central/?may=truong). Trang nhớ máy và chức năng khi tải lại hoặc quay lại từ ứng dụng gốc.

Console lấy dữ liệu tự động mỗi 5 giây khi đang mở, cập nhật khi trở lại màn hình hoặc có mạng, và chỉ chạy một lần lấy dữ liệu tại một thời điểm trên mỗi máy. Cấu hình “Thủ công” ở các phiên bản cũ không dừng lịch mới.

Khi một API quản lý từ chối thiết bị, Console cung cấp liên kết **Mở ứng dụng gốc** của đúng máy. HP Z840 có manifest standalone riêng và chặn iframe. Nếu muốn mở với cửa sổ độc lập, cài DFT Console qua **Cài ứng dụng** và mở từ biểu tượng. Muốn dùng giao diện gốc của HP Z840 theo cách tương tự thì cài từ chính địa chỉ HP Z840 trên thiết bị đó. Quyết định mở liên kết ngoài phạm vi ứng dụng do hệ điều hành và trình duyệt quản lý.

Trung tâm điều khiển đa máy chủ:

- Tab header gồm Tổng quan, PC và HP Z840. Chọn máy sẽ chuyển toàn bộ menu, tác vụ, hàng đợi, MPI, lịch sử, thông báo và tài nguyên sang đúng máy đó. ID `pc`/`truong`, URL API và các khóa cấu hình/token đã lưu được giữ nguyên; HP Z840 là tên hiển thị của máy `truong`.
- Điều khiển tác vụ tái sử dụng `/api/central-control`: dừng/xóa, giữ, tiếp tục, chạy lại, đổi thứ tự và hoán đổi. MPI được đọc từ `/api/central-detail`; nút dừng MPI điều khiển tác vụ DFT tương ứng, không tự thêm API kill PID chưa có trên máy chủ. Hàng đợi gửi kèm thứ tự dự kiến để giữ nguyên cơ chế kiểm tra xung đột của backend.
- Giao diện gốc mở bên trong trang để sử dụng các chức năng riêng, tạo tác vụ và chức năng chưa có API trung tâm. Đây là UI thực của máy, không phải bản mô phỏng. Không báo tải thành công chỉ dựa vào sự kiện iframe load: máy chủ phải cho phép nhúng bằng CSP trước. Tải mới tự động được hoãn khi đang thao tác, mở hộp thoại hoặc đang dùng giao diện gốc để tránh mất dữ liệu đang nhập.
- Một máy mất kết nối không chặn kết quả cập nhật của máy khác. Dữ liệu cũ được đánh dấu, không được cộng vào tổng; máy đang chọn vẫn hiển thị trạng thái ngoại tuyến và menu vẫn hoạt động.
- Desktop từ 1101 px sử dụng Grid/Flex với `100dvh`, không cuộn toàn trang. Bảng tác vụ, MPI, danh sách thông báo và vùng nội dung dài có cuộn riêng. Điện thoại/máy tính bảng tiếp tục cuộn trang. Font thống nhất `Arial, "Segoe UI", sans-serif`, bao gồm SVG và hộp thoại xác nhận.

Thêm máy chủ:

Thêm một mục trong `hosts.js` với `id` ổn định, `name`, `url` HTTPS gốc và `image` tùy chọn. Các tab, bộ lọc, tổng số máy và vùng quản lý được sinh từ danh sách này. Máy mới cần API central V2 tương thích và cấu hình Origin giống DFT Console. Không đổi ID máy đã có hoặc đưa token vào file công khai. PC vẫn là nơi lưu cài đặt dùng chung kể cả khi đổi thứ tự danh sách.

Trên GitHub Pages, mỗi máy có bốn đồng hồ kim theo thứ tự CPU, RAM, nhiệt CPU và ổ trống. CPU, RAM và ổ trống dùng thang 0–100%. Nhiệt độ dùng thang 0–120 °C. Số trên mặt đồng hồ được làm tròn, kim dùng giá trị gốc. Nhấn đồng hồ để xem số chi tiết và thông tin cảm biến hoặc dung lượng. RAM và dung lượng đĩa được hiển thị ngay dưới dãy đồng hồ. Phần trăm ổ trống được tính từ `available_bytes / total_bytes × 100`. Nếu thiếu số liệu, đồng hồ hiện dấu gạch và bỏ kim. Số liệu lưu trên thiết bị được đánh dấu khi máy mất kết nối.

Triển khai giao diện:

1. GitHub Pages triển khai thư mục gốc của nhánh `main` tại `GinHust/dft-central`. Phát hành cùng lúc `index.html`, `styles.css`, `hosts.js`, `telemetry.js`, `device-sync.js`, `app.js`, `updates.js` và `sw.js` cùng ảnh, manifest và icon. [Mở DFT Console](https://ginhust.github.io/dft-central/).
2. Sau lần tải bản này đầu tiên, các thiết bị đang mở web kiểm tra bản mới mỗi 60 giây và khi quay lại ứng dụng/có mạng. Service worker chỉ kích hoạt khi tải đủ bộ giao diện; tự tải lại sau khi thao tác API đang chạy hoàn tất. Thiết bị offline tiếp tục dùng bản đã lưu, cập nhật lại khi có mạng. Không có cơ chế tự đẩy thay đổi mã nguồn chưa triển khai từ máy tính này lên GitHub.
3. Khi phát hành bản sau, đổi VERSION trong `sw.js`, phiên bản query của các file trong `index.html` và nhãn phiên bản. Không đặt token hoặc tệp cấu hình máy chủ trong GitHub Pages.

Tùy chọn cho quản trị viên máy chủ muốn bật quản lý tập trung qua danh tính Tailscale:

GitHub Pages là hosting tĩnh, không thể tự xác thực thay API hiện tại hoặc lưu cài đặt giữa thiết bị. Không cần thêm dịch vụ trung gian; phần mở rộng dưới đây chạy bên trong `monitor.py` hiện có. Bản code trong thư mục này chưa được cài lên PC/TRUONG và chưa được kiểm chứng với `monitor.py` thực của bạn.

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

Đọc, đánh dấu và xóa thông báo vẫn qua API đúng máy. Đăng ký/quyền Web Push vẫn thuộc origin từng máy chủ; trình duyệt không cho yêu cầu quyền thông báo từ iframe khác origin. Vì vậy giữ liên kết tùy chọn “Cấp quyền Web Push” tới web gốc chỉ cho bước cấp quyền, trong khi việc quản lý tác vụ không cần tab trình duyệt mới. Nguồn: [MDN Notifications API](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API/Using_the_Notifications_API).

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
