DFT Console v26.96

**QE Structure Viewer (v26.96):** Với `CELL_PARAMETERS (alat=1.88972599)`, trình xem nhận đây là giá trị Bohr được làm tròn để biểu diễn 1 Å. Khi chuyển hexagonal sang orthorhombic, trục `c` giữ nguyên chiều dài gốc; tọa độ nguyên tử đổi trực tiếp theo cơ sở mới, giữ nguyên tọa độ `z` phân số. Gói độc lập: `qe-structure-viewer-v26.96.zip`.

**Web Push không giới hạn số đăng ký (v26.95):** Cập nhật monitor trên PC bằng gói mới để bỏ hai mức chặn 8 và 20. Gói sửa đúng dòng giới hạn trong `push_action` của monitor gốc, giữ nguyên các thao tác thông báo khác và tạo bản sao theo cơ chế cài đặt hiện có. Trên PC, chạy bằng tài khoản `pc`:

```sh
cd "$(mktemp -d)" && curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.95' && python3 dft-monitor-update.pyz --file /home/pc/JobMonitor/monitor.py && systemctl --user restart qe-monitor.service
```

Máy `truong` có tự cập nhật monitor sẽ nhận gói mới qua cơ chế hiện có; nếu chưa bật tự cập nhật, chạy gói tương tự với đường dẫn monitor của máy đó và khởi động lại dịch vụ đang dùng. Việc xóa các đăng ký cũ cần kiểm tra riêng, không được xóa tệp trạng thái Web Push.

**Điều khiển lệnh ngoài TSP trên web lẻ (v26.56):** Dòng ngoài TSP đang chạy có icon dừng giống job TSP. Dòng đã kết thúc có icon xóa và chạy lại giống job TSP. Chạy lại sẽ nộp lệnh vào hàng đợi TSP từ lịch sử đã lưu trên monitor, không nhận lệnh tùy ý từ trình duyệt; job mới sau đó dùng được chức năng hàng đợi TSP. Monitor lưu đầy đủ argv cho lượt chạy mới và không đưa tham số này ra API xem. Với lịch sử cũ, monitor chỉ chạy lại được khi khôi phục lệnh an toàn; trường hợp không đủ thông tin sẽ báo lỗi rõ. Bố cục bảng giữ nguyên. Cần cập nhật monitor trên PC và truong.

**Xóa tác vụ trên web lẻ (v26.55):** Bảng Danh sách tác vụ trở lại bố cục và thứ tự trước v26.51; không có thanh sắp xếp mới, nền dòng riêng hay nút Dừng dạng chữ. Trong bảng cũ, ô chọn và nút xóa hàng loạt xử lý chung job TSP với lệnh ngoài TSP. Lịch sử ngoài TSP đã kết thúc được xóa khỏi monitor; lệnh ngoài TSP đang chạy được dừng sau xác nhận. Nút giữ, chạy lại và hoán đổi của TSP hoạt động như trước. Cài gói monitor trên PC và truong để web lẻ nhận thay đổi.

**Tiến trình MPI (v26.50):** Tab MPI của Console đọc danh sách MPI từ monitor cả khi thiết bị chỉ có quyền xem danh sách tác vụ. Monitor gắn tiến trình `mpirun` con vào lệnh Python ngoài TSP đã sinh ra nó; một script được nhận diện là có MPI nhưng chưa thấy tiến trình MPI sẽ hiện trạng thái riêng với số ranks để trống. Dữ liệu được cập nhật trên từng máy, giữ quyền điều khiển TSP như trước. Cài gói monitor mới trên PC và truong để hai máy cung cấp dữ liệu này.

**Nút Home và thẻ đang chạy (v26.49):** Header Console và web gốc có nút Home ngay cạnh chuông. Trên web gốc, Home mở Tổng quan của DFT Console. Thẻ **Tác vụ đang được thực thi** chỉ hiện thư mục đang chạy; đường dẫn trong `/home/<tên người dùng>/` được rút gọn trên thẻ, còn đường dẫn đầy đủ vẫn ở bảng tác vụ và chú giải khi trỏ vào thư mục. Cần cập nhật gói monitor trên từng máy để thấy nút Home và thẻ mới ở web gốc.

**Tác vụ đang thực thi (v26.48):** Web gốc PC và truong hiển thị lệnh submit ngoài TSP đang chạy ngay trên thẻ **Tác vụ đang được thực thi**. Từ v26.49, thẻ chỉ hiện thư mục; lệnh nhập ở terminal vẫn nằm trong bảng tác vụ. Thẻ tiếp tục hiển thị các thư mục của job TSP nếu có. Khi lệnh ngoài TSP kết thúc, dòng này biến mất khỏi thẻ nhưng lịch sử MPI liên quan vẫn được giữ theo quy tắc 14 ngày. Cập nhật gói monitor trên mỗi máy và khởi động lại tiến trình phục vụ web gốc để dùng bản mới.

**Hàng đợi chung (v26.47):** Tab Hàng đợi trên Console hiển thị tác vụ đang chạy cùng job đang chờ của từng máy, kể cả lệnh submit trực tiếp ở terminal. Web gốc PC và truong cũng đưa lệnh ngoài TSP vào cùng bảng tác vụ, có nhãn **Ngoài TSP** và phân trang chung. Những lệnh này được theo dõi để chặn TSP chạy chồng; thao tác hoán đổi, kéo, tạm giữ và dừng vẫn chỉ dành cho job TSP. Trên Tổng quan, **Đang chạy** mở web gốc của máy tương ứng, còn **Đang chờ** mở danh sách trong Console. Cần cài gói monitor v26.47 trên từng máy để web gốc nhận giao diện mới.

**Hàng đợi TSP và lệnh terminal (v26.46):** Khi monitor thêm chốt chờ để tránh chạy chồng lệnh terminal, chốt chỉ tồn tại bên trong TSP và không tham gia danh sách ID dùng để di chuyển hoặc hoán đổi job thật. Các nút sắp xếp trên Console và web gốc dùng lại đúng hàng đợi TSP; từ v26.47 job ngoài TSP hiển thị cùng bảng với nhãn nguồn và không có nút điều khiển TSP. Cần cập nhật gói monitor trên cả PC và truong rồi khởi động lại dịch vụ của mỗi máy.

**Đồng hồ và điện thoại (v26.45):** Tổng quan luôn hiển thị mọi máy trong cùng trang. Nền xanh phủ đến cuối màn hình; đồng hồ điện thoại có mốc 0, 50, 100. Nhiệt CPU dùng thang 0–100 °C. “Dung lượng” hiển thị phần ổ đĩa đã dùng và số GiB đã dùng/tổng; khi monitor cung cấp `used_bytes`, phép tính loại trừ phần dung lượng dự trữ của hệ thống. Web gốc PC và truong nhận cùng thang nhiệt độ và cách tính sau khi cài gói monitor mới.

**Chốt TSP khi có lệnh terminal (v26.44):** Monitor quét các lệnh Python và MPI chạy trực tiếp của cùng tài khoản mỗi 0,5 giây. Khi thấy tác vụ ngoài TSP, monitor đặt một chốt ở đầu phần hàng đợi TSP và giữ một slot cho đến khi tác vụ thủ công kết thúc (kèm 2 giây ổn định). TSP được đặt về một slot để các job tính toán không chạy đồng thời. Chốt ẩn khỏi bảng tác vụ thường; các nút giữ, chạy lại, xóa và sắp xếp TSP gốc vẫn hoạt động. Chốt đang chạy được khôi phục sau khi monitor khởi động lại. Cơ chế này không dừng một job TSP đã bắt đầu trước khi lệnh thủ công xuất hiện; để bảo đảm tuyệt đối, mọi lệnh tính toán phải được nạp qua cùng hàng đợi TSP.

[Cách cập nhật toàn bộ hệ thống trên PC và truong](UPDATE-SYSTEM.md).

**Monitor gốc (bản mở rộng ngoài TSP):** Bản sửa v26.42 giữ `/api/status` và bảng TSP của web gốc dùng đúng `snapshot()` ban đầu. Các lệnh Python chạy trực tiếp và `mpirun`/`mpiexec`/`srun` được lấy từ `/proc` của cùng tài khoản rồi hiển thị cùng bảng từ v26.47 với nhãn **Ngoài TSP**; chúng không nhận các nút dừng, giữ, chạy lại và sắp xếp TSP. Lịch sử MPI ngoài TSP vẫn có nút xóa riêng, tự xóa sau 14 ngày. API quản lý tập trung tiếp tục trả cả dữ liệu TSP lẫn lệnh terminal, với thao tác điều khiển chỉ dành cho TSP. Script Python chỉ vẽ plot có thể hiện khi đang chạy nhưng không được lưu vào lịch sử MPI. Script gọi MPI được nhận diện từ mã nguồn hoặc tiến trình `mpirun` con đang chạy.

Một lệnh nhập ở terminal chỉ tạo một dòng đại diện. Nếu `python3 run.py` sinh thêm Python, shell hoặc `mpirun` ở bên trong, các tiến trình con được dùng để nhận diện lịch sử MPI nhưng không tạo thêm tác vụ hay hàng riêng trong bảng MPI. Lệnh `mpirun` được nhập trực tiếp ở terminal vẫn là một tác vụ riêng.

Để cập nhật monitor gốc trên mỗi máy, tải lại gói và chạy bằng tài khoản sở hữu monitor. Dùng đường dẫn `/home/pc/JobMonitor/monitor.py` trên PC, `/home/truong/JobMonitor/monitor.py` trên truong; sau đó khởi động lại dịch vụ monitor của máy. Ví dụ trên PC:

```sh
cd "$(mktemp -d)" && curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.56' && python3 dft-monitor-update.pyz --file /home/pc/JobMonitor/monitor.py
systemctl --user restart qe-monitor.service
```

**Cập nhật 26.40:** Monitor lưu riêng các lượt chạy MPI ngoài TSP, gồm lệnh `mpirun`/`mpiexec`/`srun` trực tiếp và script Python gọi các lệnh này hoặc dùng `mpi4py`. Script chỉ vẽ plot không được lưu. Bản ghi đã kết thúc tự xóa sau 14 ngày và có thể xóa sớm từng bản ghi hoặc hàng loạt. Khi không biết mã thoát của tiến trình ngoài TSP, giao diện hiển thị "Đã kết thúc" thay vì khẳng định thành công. Console và web monitor gốc cùng xóa trên cơ sở dữ liệu của máy chủ; tác vụ đang chạy và tệp tính toán không bị xóa. Nút xóa lịch sử chung trong Console xử lý cả TSP lẫn ngoài TSP trên máy được chọn.

Để kích hoạt lịch sử trên PC và truong, chạy trên **mỗi máy** bằng tài khoản đang chạy monitor (đổi đường dẫn `/home/pc/JobMonitor/monitor.py` thành `/home/truong/JobMonitor/monitor.py` trên truong):

```sh
cd "$(mktemp -d)" && curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.56' && python3 dft-monitor-update.pyz --file /home/pc/JobMonitor/monitor.py
```

Khởi động lại dịch vụ monitor sau khi cập nhật. Trên PC: `systemctl --user restart qe-monitor.service`. Lịch sử nằm trên từng máy, nên iPhone, iPad và desktop đọc cùng bản ghi sau khi được cấp quyền. Monitor chỉ nhận diện lượt chạy đang tồn tại khi nó quét `/proc`; tác vụ quá ngắn kết thúc giữa hai lần quét một giây có thể không được ghi.

Chạm tên **PC** hoặc **truong** trên thẻ Tổng quan để mở trực tiếp ứng dụng gốc trong cùng cửa sổ. Các lối tắt đã lưu [PC](https://ginhust.github.io/dft-central/?may=pc) và [truong](https://ginhust.github.io/dft-central/?may=truong) cũng chuyển đến ứng dụng tương ứng.

Trên iPad, iPhone và desktop, Tổng quan tự đọc CPU, RAM, nhiệt độ, dung lượng ổ đĩa và số tác vụ đang chạy hoặc đang chờ. Khi monitor có API Tổng quan, thiết bị mới và ứng dụng lưu trên Màn hình chính đọc trực tiếp qua HTTPS. Người xem không cần nhập token, mở liên kết xác minh hoặc dùng Tailscale nếu địa chỉ máy đã truy cập được qua Internet. Cập nhật Console giữ nguyên địa chỉ API.

Khi Console hiển thị trên màn hình, mỗi máy có thể nhận một lượt đọc mới mỗi giây. Kết quả hiển thị ngay khi máy trả lời. Một yêu cầu đang chờ sẽ hoàn tất trước khi máy đó được hỏi tiếp. Khi mất liên lạc, Console giữ bản đọc gần nhất, giãn dần thời gian thử lại đến 15 giây và thử ngay khi thiết bị có mạng hoặc khi mở lại ứng dụng. Thông báo và cài đặt cá nhân được đồng bộ độc lập với số đo.

Khi một API quản lý từ chối thiết bị, tên máy vẫn mở được ứng dụng gốc. truong có manifest standalone riêng và chặn iframe. Nếu muốn mở với cửa sổ độc lập, cài DFT Console qua **Cài ứng dụng** và mở từ biểu tượng. Muốn dùng giao diện gốc của truong theo cách tương tự thì cài từ chính địa chỉ truong trên thiết bị đó. Quyết định mở liên kết ngoài phạm vi ứng dụng do hệ điều hành và trình duyệt quản lý.

Trung tâm điều khiển đa máy chủ:

- Quản lý tác vụ, Hàng đợi TSP, Lịch sử tính toán và Tiến trình MPI cùng với Thông báo và Cài đặt có ba phạm vi: Toàn hệ thống, PC và truong. Ở phạm vi tổng hợp, tên máy xuất hiện cạnh mã tác vụ; mỗi lệnh và mỗi lần xóa lịch sử đều nhắm đến một máy cụ thể. Khi chuyển mục, Console giữ máy đang chọn. Nút **Xóa lịch sử** yêu cầu xác nhận tên máy và số bản ghi đã kết thúc. Tệp kết quả vẫn nằm trên máy. Hộp thư chung tiếp tục nhận tin mọi máy khi đang xem một máy riêng.
- Trên Tổng quan, nhấn tên máy để mở ứng dụng gốc. Tên thư mục đang chạy và thư mục đầu hàng đợi hiển thị bằng Arial nét thường, tự ngắt dòng trên điện thoại. Nhấn vào số **Đang chờ** để xem hàng đợi của máy trong Console.
- Điều khiển tác vụ tái sử dụng `/api/central-control`: dừng/xóa, giữ, tiếp tục, chạy lại, đổi thứ tự và hoán đổi. MPI được đọc từ `/api/central-detail`; nút dừng MPI điều khiển tác vụ DFT tương ứng, không tự thêm API kill PID chưa có trên máy chủ. Hàng đợi gửi kèm thứ tự dự kiến để giữ nguyên cơ chế kiểm tra xung đột của backend.
- Monitor nhận diện thêm script chạy trực tiếp bằng `python3 script.py` hoặc `python3 -m module` của cùng tài khoản từ `/proc`. Console hiển thị tên script/module, thư mục làm việc, thời gian và số tiến trình cùng script. PC bỏ qua tiến trình nền `autowifi.py`. Các dòng này là **chỉ xem**; nút điều khiển TSP không áp dụng cho chúng. Không thể suy ra tên script từ `python3 -c` hoặc từ tiến trình thuộc tài khoản khác.
- Giao diện riêng của máy dùng địa chỉ HTTPS gốc và chức năng do máy chủ cung cấp. Nút Quay lại của trình duyệt đưa về Console. Console giữ màn hình nhập liệu khi cài bản cập nhật ứng dụng.
- Một máy mất kết nối không chặn kết quả của máy khác. Trang Tổng quan đánh dấu dữ liệu cũ và chỉ cộng số liệu của máy trực tuyến.
- Desktop từ 1101 px sử dụng Grid/Flex với `100dvh`, không cuộn toàn trang. Bảng tác vụ, MPI, danh sách thông báo và vùng nội dung dài có cuộn riêng. Điện thoại/máy tính bảng tiếp tục cuộn trang. Font thống nhất `Arial, "Segoe UI", sans-serif`, bao gồm SVG và hộp thoại xác nhận.

Thêm máy chủ:

Thêm một mục trong `hosts.js` với `id` ổn định, `name`, `url` HTTPS gốc và `image` tùy chọn. Các tab, bộ lọc và vùng quản lý được sinh từ danh sách này. Máy mới cần API central V2 tương thích và cấu hình Origin giống DFT Console. Không đổi ID máy đã có hoặc đưa token vào file công khai. Mỗi monitor lưu công tắc thông báo của chính máy đó, tách trạng thái chung của admin và trạng thái riêng từng thiết bị thường.

Trên GitHub Pages, mỗi máy có bốn đồng hồ kim theo thứ tự CPU, RAM, nhiệt CPU và ổ trống. CPU, RAM và ổ trống dùng thang 0–100%. Nhiệt độ dùng thang 0–120 °C. Số trên mặt đồng hồ được làm tròn, kim dùng giá trị gốc. Dung lượng RAM và đĩa nằm ngay dưới mặt đồng hồ tương ứng. Hai hàng Đang chạy và Đang chờ hiển thị số tác vụ, tên đầu danh sách và liên kết đến web gốc hoặc danh sách hàng đợi theo máy. Máy chưa nhận được mẫu chỉ hiện tên và trạng thái. Phần trăm ổ trống được tính từ `available_bytes / total_bytes × 100`. Nếu thiếu số liệu, đồng hồ hiện dấu gạch và bỏ kim. Số liệu lưu trên thiết bị được đánh dấu khi máy mất kết nối.

Triển khai giao diện:

1. GitHub Pages triển khai thư mục gốc của nhánh `main` tại `GinHust/dft-central`. Phát hành cùng lúc `index.html`, `styles.css`, `hosts.js`, `telemetry.js`, `device-sync.js`, `app.js`, `updates.js` và `sw.js` cùng ảnh, manifest và icon. [Mở DFT Console](https://ginhust.github.io/dft-central/).
2. Sau lần tải bản này đầu tiên, các thiết bị đang mở web kiểm tra bản mới mỗi 60 giây và khi quay lại ứng dụng/có mạng. Service worker chỉ kích hoạt khi tải đủ bộ giao diện; tự tải lại sau khi thao tác API đang chạy hoàn tất. Thiết bị offline tiếp tục dùng bản đã lưu, cập nhật lại khi có mạng. Không có cơ chế tự đẩy thay đổi mã nguồn chưa triển khai từ máy tính này lên GitHub.
3. Khi phát hành bản sau, đổi VERSION trong `sw.js`, phiên bản query của các file trong `index.html` và nhãn phiên bản. Không đặt token hoặc tệp cấu hình máy chủ trong GitHub Pages.

### Kết nối tự động và thông báo trên thiết bị

Gói này cũng áp dụng Arial cho toàn bộ nội dung web gốc mà monitor phục vụ, kể cả các nhãn và bảng có CSS riêng. Trên mỗi máy Ubuntu, đăng nhập bằng tài khoản đang chạy monitor, tải [gói cập nhật monitor](https://ginhust.github.io/dft-central/dft-monitor-update.pyz) rồi chạy trong thư mục chứa tệp:

```sh
python3 dft-monitor-update.pyz
```

Gói tìm monitor V2 của tài khoản đang chạy và sao lưu trước khi cập nhật. Chạy gói một lần trên mỗi máy phục vụ số liệu. API chỉ đọc `/api/central-overview` công bố số đo, hai số đếm và tên thư mục đầu tiên đang chạy hoặc đang chờ cho người có thể truy cập địa chỉ máy. Tên dưới thư mục cá nhân hiển thị theo đường dẫn tương đối. Với thư mục tuyệt đối ở nơi khác, monitor gửi tên cuối. Mặc định danh sách tác vụ dùng API quản lý. Chủ máy có thể bật danh sách chỉ xem như hướng dẫn bên dưới. Nếu monitor không tự tải lại mã nguồn, khởi động lại dịch vụ monitor. Nếu có nhiều monitor, dùng `--file /đường/dẫn/monitor.py` để chọn. Danh sách tài khoản quản lý hiện có được giữ nguyên. Với bản cài mới có thể thêm `--user` để bật danh tính Tailscale cho quản lý. Những lần cập nhật giao diện sau đó không yêu cầu chạy lại gói này.

Để đồng bộ hàng đợi và lịch sử TSP giữa desktop, iPhone và iPad ngoài mạng riêng, chủ máy có thể bật chế độ chỉ xem bằng lệnh sau trên **từng máy Ubuntu**. Khi bật, người truy cập được URL HTTPS của monitor có thể xem ID, thứ tự, thư mục dự án, trạng thái, mã kết quả và thời lượng của tác vụ. Lệnh chạy, đường dẫn tuyệt đối và thao tác thay đổi hàng đợi tiếp tục dùng phiên quản lý.

```sh
cd "$(mktemp -d)" && curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?v=26.56' && python3 dft-monitor-update.pyz --discover --share-work
```

Cài gói bình thường giữ nguyên lựa chọn chia sẻ của máy. Dùng `--discover --private-work` khi muốn thu hồi chế độ chỉ xem. Khi tab đang mở hoặc thiết bị quay lại ứng dụng, Console lấy danh sách mới từ cùng monitor phục vụ desktop. Hàng đợi phản ánh thứ tự TSP hiện tại. Lịch sử hiển thị các tác vụ đã kết thúc còn trong TSP và cập nhật khi bản ghi bị xóa trên máy.

Trên iPhone hoặc iPad từ phiên bản 16.4, mở DFT Console từ Màn hình chính, chạm **Thông báo → Bật thông báo trên thiết bị → Cho phép**. Console chuẩn bị khóa và dịch vụ nhận tin trước khi chạm. Mỗi máy chỉ hiện **Đã bật gửi nền** sau khi monitor lưu đăng ký. Có thể thử lại riêng các nguồn còn thiếu bằng nút trong hộp thư. Nếu trước đó đã từ chối, vào **Cài đặt → Thông báo → DFT Console** để cho phép. [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

Máy có phiên quản lý vẫn nhận thông báo chi tiết qua `/api/central-push`. Với monitor từ v26.19, người xem Tổng quan có thể đăng ký qua `/api/central-overview-push` để nhận mã tác vụ, kết quả, thư mục dự án và giờ kết thúc. Khi TSP thiếu giờ hoàn tất, Console ghi rõ giờ monitor phát hiện tác vụ đã kết thúc. Chạm thông báo sẽ mở hộp thư của máy. Thiết bị chỉ xem Tổng quan lưu tối đa 100 thông báo mới đã nhận cho mỗi máy. Đường dẫn tuyệt đối, lệnh chạy và lịch sử chung trên máy chủ chỉ hiện trong phiên quản lý. Monitor dùng khóa Web Push của chính máy. Bản cập nhật v26.95 bỏ giới hạn số đăng ký thông báo trên cả API Tổng quan và monitor gốc; đăng ký trùng endpoint vẫn được kiểm tra. Một máy ngoại tuyến không cản việc đăng ký máy còn lại.

truong dùng hai cổng cho cùng monitor ở `127.0.0.1:8080`. Liên kết mở ứng dụng gốc dùng cổng 443. Khi một lượt đọc qua cổng đó bị từ chối hoặc mất kết nối, Console thử xác minh tài khoản qua `/api/central-session` tại cổng 8443 của cùng máy. Sau khi xác minh thành công, số liệu, thông báo và thao tác quản lý dùng kết nối riêng qua Tailscale Serve. Nếu cổng riêng chưa được thiết lập, chạy trên truong:

```sh
sudo tailscale serve --bg --https=8443 http://127.0.0.1:8080
tailscale serve status
```

Trạng thái cần thấy là `:8443 (tailnet only)`. Thiết bị truy cập cần có quyền tới cổng này trong tailnet. [Tailscale Serve và danh tính người dùng](https://tailscale.com/docs/features/tailscale-serve#identity-headers)

#### Quyền quản lý riêng qua HTTPS công khai

**Điều khiển từ iPhone và iPad.** Trên thiết bị đang quản lý, mở **Cài đặt → Quyền điều khiển → Tạo liên kết cho thiết bị khác**. Chọn **Toàn hệ thống** để cấp quyền cho các máy đang quản lý hoặc chọn riêng một máy. Sao chép liên kết, rồi dán vào **Cài đặt → Quyền điều khiển → Kích hoạt** trong ứng dụng trên thiết bị nhận. Mỗi thiết bị nhận một liên kết riêng, hiệu lực 10 phút. Dùng trực tiếp trong ứng dụng đã thêm vào Màn hình chính để lưu phiên ở đó. Thiết bị dùng lại phiên sau khi tải lại và cập nhật Pages.

Monitor v26.21 hỗ trợ tạo liên kết từ phiên quản lý. Chủ máy cũng có thể cập nhật và lấy liên kết trong cùng một lệnh bằng `python3 dft-monitor-update.pyz --discover --control-link truong` (máy PC dùng `pc`). Tùy chọn `--share-work` chỉ liên quan đến dữ liệu công khai. Nếu máy đã có lệnh `central_auto.py link`, liên kết được tạo từ Terminal cũng dùng được với nút **Kích hoạt**. Khi thu hồi một phiên quản lý, monitor cũng thu hồi các phiên và liên kết mà trình duyệt đó đã cấp. Thiết bị được một trình duyệt cấp quyền có thể chạy các lệnh tác vụ và không thể cấp quyền tiếp.

Nếu PC đã báo `Upgraded … monitor.py.v25-backup` rồi dừng ở `central_auto.py already exists at destination`, chạy lại riêng bước sau trong Terminal của PC bằng tài khoản sở hữu monitor.

```sh
cd "$(mktemp -d)" && curl -fsSLo dft-monitor-update.pyz 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz?fix=pc-module-1' && python3 dft-monitor-update.pyz --file /home/pc/JobMonitor/monitor.py --control-link pc
```

Bộ cài dùng lại tệp trùng nội dung. Nếu tệp khác nội dung, bộ cài đặt module bên cạnh và in tên mới. Khi dùng các lệnh `link`, `list` hoặc `revoke` bên dưới, dùng tên module được in. Các lần cập nhật bằng gói `.pyz` tự nhận diện module đã cài.


Phần này dành cho người muốn quản lý tác vụ ngay trong Console. Tổng quan luôn đọc API công khai của monitor đã cập nhật. Console tự dùng lại phiên của trình duyệt đã kết nối khi cập nhật giao diện. Nếu đang trong tailnet, Console cũng tự dùng danh tính máy chủ đã xác minh. Trên một trình duyệt mới ngoài tailnet, cài gói monitor mới trên HP, rồi chạy lệnh sau bằng tài khoản sở hữu monitor:

```sh
python3 ~/JobMonitor/central_auto.py link
```

Mở liên kết riêng vừa in trên iPad trong vòng 10 phút. Console tự liên kết và lưu phiên cho những lần sau. Người có liên kết chưa sử dụng có thể nhận quyền quản lý máy, nên chỉ chuyển nó đến thiết bị của bạn. Mỗi liên kết cấp quyền cho một trình duyệt. Khi dùng ứng dụng Màn hình chính, mở liên kết trong cùng nơi lưu phiên. Việc xóa dữ liệu trang hoặc chuyển sang trình duyệt có kho dữ liệu riêng cần một liên kết mới.

Console bỏ phần mã khỏi thanh địa chỉ và chỉ gửi yêu cầu liên kết đến monitor tương ứng. Máy chủ lưu bản băm, kiểm tra tài khoản được phép và vẫn tôn trọng việc thu hồi quyền. Chủ máy có thể dùng `python3 ~/JobMonitor/central_auto.py list` để xem mã quản lý các phiên, và `python3 ~/JobMonitor/central_auto.py revoke MÃ` để thu hồi một phiên. Giữ Funnel hoạt động trên HP để iPad ngoài tailnet truy cập được.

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
- Bố cục Desktop: toàn bộ phạm vi/màn hình ở 1366×768, 1920×1080 và 2560×1440 không có cuộn trang; 120 tác vụ dài cuộn trong bảng. Ảnh kiểm tra nằm trong `.preview/console-*` và dùng dữ liệu fixture, không phải thông số thật PC/truong.
- Header/font và responsive: kiểm tra Arial cho toàn bộ DOM/SVG, header không tràn và sáu độ rộng từ 320 đến 1440 px, cùng các độ phân giải Desktop nói trên; giữ sidebar trượt trên điện thoại.
- Kết nối/đồng bộ: hai thiết bị, gửi lại sau mất mạng, thông báo lỗi xác thực, cập nhật bản phát hành mới và tải lại offline.
- Python: HTTP server tạm xác nhận danh tính/Origin/loopback, lưu cài đặt tách người dùng, ghép thay đổi, CSP nhúng giới hạn origin, bảo toàn script/Content-Length HTML gốc và trình cài có backup/chặn cài lặp.

Các kiểm tra này không thay thế kiểm tra với `monitor.py`, Tailscale và dữ liệu thực sau khi triển khai lên PC/truong.
