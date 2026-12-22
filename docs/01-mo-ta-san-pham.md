# 01 · Mô tả sản phẩm — HOLO Construction

**HOLO Construction** — phần mềm cho **đội thi công xây dựng**: lập **dự toán** công trình theo giai đoạn và hạng
mục (khối lượng × đơn giá, định mức vật tư, nhân công, thầu phụ, chi phí khác); chia **mốc thanh toán** theo hợp
đồng; theo dõi **tiến độ** so kế hoạch; phân đội và **chấm công**; **xuất vật tư** cho công trình theo lô và tính
**hao hụt**; ghi **nhật ký công trường**, khối lượng thực hiện, **ảnh hiện trường**; **nghiệm thu giai đoạn**;
quản lý **phát sinh** có người duyệt; thanh toán **thầu phụ**; thu tiền chủ đầu tư, **giữ lại bảo hành**;
**quyết toán**; báo cáo dự toán so thực tế, công nợ, dòng tiền và lãi từng công trình.

Hướng đến nhà thầu nhỏ và đội thi công 5–80 người: xây nhà ở, cải tạo, sửa chữa, hoàn thiện nội thất, thi công
điện nước, làm cùng lúc vài công trình. Thuộc bộ HOLO: chạy **offline trên một máy Windows** hoặc **trên VPS**
(nhiều máy, điện thoại ở công trường qua mạng), giao diện Việt / Anh, sáng / tối, mã nguồn mở GPL-3.0-or-later.

> Phần mềm **chỉ ghi nhận** số liệu do người dùng nhập. Không thay cho quy chuẩn, tiêu chuẩn xây dựng, quy định
> an toàn lao động hay hồ sơ pháp lý công trình (xem `MIEN-TRU-TRACH-NHIEM.md`).

## Khác phần mềm bán hàng
| Nghiệp vụ | Bán hàng | Đội thi công |
|---|---|---|
| Đơn vị quản lý | Hóa đơn | **Công trình** kéo dài nhiều tháng, nhiều giai đoạn |
| Giá bán | Theo mặt hàng | **Dự toán**: khối lượng × đơn giá từng hạng mục; thay đổi qua **phát sinh** được duyệt |
| Thu tiền | Một lần | **Theo mốc** gắn nghiệm thu giai đoạn, **giữ lại bảo hành** tới hết hạn |
| Chi phí | Giá vốn | Vật tư theo lô xuất ra công trình, **chấm công**, **thầu phụ**, máy, vận chuyển |
| Kiểm soát | Tồn kho | **Hao hụt** so định mức × khối lượng đã làm; tiến độ so kế hoạch |

## Lõi nghiệp vụ
1. **Vật tư & kho** — danh mục vật tư, đơn giá dự toán, tồn tối thiểu; nhập kho theo lô (nhà cung cấp, số hóa
   đơn); hao hụt, kiểm kê có lý do; sổ kho.
2. **Đội & công nhân** — đội, đội trưởng; công nhân, tay nghề, đơn giá một công.
3. **Công trình & dự toán** — chủ đầu tư, hợp đồng, thời gian, tỷ lệ giữ lại, thời hạn bảo hành; giai đoạn →
   hạng mục (khối lượng, đơn giá hợp đồng, định mức vật tư, nhân công, thầu phụ, chi phí khác / 1 đơn vị, kế hoạch,
   đội); mốc thanh toán. Khởi công **chốt dự toán gốc**.
4. **Hiện trường** — khối lượng thực hiện theo ngày, nhật ký (thời tiết, nhân lực, nội dung, vướng mắc), ảnh;
   nghiệm thu giai đoạn đạt / không đạt kèm thành phần tham gia.
5. **Vật tư, nhân công, thầu phụ, chi phí** — xuất / trả vật tư theo lô, xuất vượt định mức có lý do; chấm công
   cả đội trong ngày, trả công; hợp đồng thầu phụ, nghiệm thu khối lượng, thanh toán có giữ lại; chi phí máy, vận
   chuyển, lán trại.
6. **Phát sinh** — đề xuất tăng / giảm khối lượng hay thêm hạng mục kèm lý do; người có quyền duyệt; duyệt xong dự
   toán và giá trị hợp đồng cập nhật, dự toán gốc vẫn giữ để so.
7. **Thu tiền & quyết toán** — mốc đủ điều kiện → đề nghị thanh toán (trừ giữ lại) → thu / hoàn tiền; bàn giao bắt
   đầu bảo hành; giải tỏa giữ lại; quyết toán chốt số liệu và khóa công trình.
8. **Báo cáo** — dự toán so thực tế theo hạng mục và công trình, tiến độ, công nợ chủ đầu tư / thầu phụ / nhân công,
   dòng tiền theo ngày, vật tư đã xuất và hao hụt, lãi công trình; xuất Excel.

## Kiểm soát chung
Phân quyền 6 vai trò (chủ thầu, quản lý dự án, chỉ huy trưởng / kỹ thuật, thủ kho, đội trưởng, kế toán); người
không có quyền xem chi phí không thấy giá vốn và lãi; nhật ký ai / lúc nào / vì sao; lịch sử riêng từng công trình;
chống bấm trùng bằng `clientKey`; tìm kiếm, lọc; xuất Excel; sao lưu tự động; đối soát ca quỹ cuối ca.
