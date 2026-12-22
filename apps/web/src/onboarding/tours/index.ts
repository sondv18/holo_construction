// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Construction. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.en.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." (hoặc tour="..." trên Card) vào JSX
// của màn tương ứng, thêm bản dịch tiếng Anh vào ../i18n.en.ts. onboarding.test.ts tự kiểm tra selector.
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Construction',
  screen: 'Bắt đầu',
  summary: 'Làm quen menu, nút trợ giúp và cách xem lại hướng dẫn.',
  // Trang Hướng dẫn: vai trò nào cũng vào được (tổng quan chỉ dành cho người có quyền xem báo cáo)
  routes: ['/guide'],
  steps: [
    {
      title: 'Chào mừng đến HOLO Construction',
      body: 'Hướng dẫn sẽ đi lần lượt qua các màn bạn được dùng, theo thứ tự công việc của một công trình. Bấm Tiếp để xem, Bỏ qua để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Các màn của đơn vị: tổng quan, công trình, chấm công, vật tư và kho, đội và công nhân, ca quỹ, báo cáo, nhật ký thao tác... Bạn chỉ thấy các màn mà tài khoản được phép dùng.',
      side: 'right',
    },
    {
      target: 'onb-help',
      title: 'Cần trợ giúp?',
      body: 'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.',
      side: 'left',
    },
  ],
};

const dashboard: TourDef = {
  id: 'dashboard',
  title: 'Tổng quan',
  screen: 'Tổng quan',
  summary: 'Việc cần làm để bắt đầu, công trình trễ, còn phải thu, phải trả, mốc chờ đề nghị thanh toán.',
  routes: ['/dashboard'],
  perms: ['report.view'],
  steps: [
    {
      target: 'onb-checklist',
      route: '/dashboard',
      optional: true,
      title: 'Việc cần làm để bắt đầu',
      body: 'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu của đơn vị). Bấm một việc để được hướng dẫn từng bước.',
      side: 'bottom',
    },
    {
      target: 'dash-stats',
      route: '/dashboard',
      title: 'Số liệu chính',
      body: 'Số công trình đang thi công và trễ tiến độ, còn phải thu chủ đầu tư, tiền giữ lại bảo hành, còn phải trả thầu phụ và nhân công, thu chi trong tháng, phát sinh chờ duyệt.',
      side: 'bottom',
    },
    {
      target: 'dash-lists',
      optional: true,
      title: 'Việc cần để ý',
      body: 'Tiến độ từng công trình so với kế hoạch (vạch đen là kế hoạch tới hôm nay), mốc thanh toán đã đủ điều kiện đề nghị, vật tư dưới mức tối thiểu.',
      side: 'top',
    },
  ],
};

const shop: TourDef = {
  id: 'shop',
  title: 'Thông tin đơn vị',
  screen: 'Cài đặt đơn vị',
  summary: 'Tên, địa chỉ, mã số thuế, tài khoản nhận chuyển khoản, dòng cuối phiếu in.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-shop',
      route: '/settings',
      title: 'Thông tin đơn vị',
      body: 'Điền tên đơn vị thi công, địa chỉ, số điện thoại, mã số thuế. Các thông tin này in trên bảng tổng hợp công trình.',
      side: 'bottom',
    },
    {
      target: 'settings-bank',
      title: 'Tài khoản nhận chuyển khoản',
      body: 'Tài khoản để chủ đầu tư chuyển tiền. Phần mềm không kết nối ngân hàng: kế toán tự đối chiếu tiền về.',
      side: 'top',
    },
    {
      target: 'settings-save',
      title: 'Lưu',
      body: 'Bấm Lưu thay đổi sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đơn vị đã có số điện thoại hoặc địa chỉ.',
      side: 'left',
    },
  ],
};

const items: TourDef = {
  id: 'items',
  title: 'Vật tư & kho',
  screen: 'Vật tư & kho',
  summary: 'Danh mục vật tư, tồn theo lô, nhập kho, hao hụt và kiểm kê, sổ kho.',
  routes: ['/items'],
  perms: ['project.view'],
  steps: [
    {
      target: 'items-filter',
      route: '/items',
      title: 'Tìm vật tư',
      body: 'Gõ mã hoặc tên. Ba tab: Vật tư, Lô đang tồn, Sổ kho (nhập, xuất cho công trình, trả về, hao hụt, kiểm kê).',
      side: 'bottom',
    },
    {
      target: 'items-list',
      optional: true,
      title: 'Tồn kho',
      body: 'Tồn là tổng các lô còn lại, không lô nào âm. Đơn giá dự toán dùng để tính chi phí vật tư theo định mức của hạng mục. Vật tư dưới mức tối thiểu có nhãn đỏ.',
      side: 'top',
    },
    {
      target: 'items-receipt',
      optional: true,
      title: 'Nhập kho theo lô',
      body: 'Mỗi lần nhập là một lô: số lượng, giá, nhà cung cấp, số hóa đơn. Xuất cho công trình làm ở màn công trình, theo lô nhập trước. Hao hụt hoặc kiểm kê trong kho bắt buộc ghi lý do.',
      side: 'left',
    },
  ],
};

const crews: TourDef = {
  id: 'crews',
  title: 'Đội & công nhân',
  screen: 'Đội & công nhân',
  summary: 'Đội thi công, công nhân, tay nghề và đơn giá một công.',
  routes: ['/crews'],
  perms: ['project.view'],
  steps: [
    {
      target: 'crews-list',
      route: '/crews',
      title: 'Đội thi công',
      body: 'Mỗi đội có đội trưởng và số điện thoại. Hạng mục được phân cho một đội để biết ai làm phần việc nào.',
      side: 'bottom',
    },
    {
      target: 'workers-list',
      title: 'Công nhân',
      body: 'Công nhân thuộc một đội, có tay nghề và đơn giá một công. Đơn giá được chốt vào mỗi lần chấm công, đổi đơn giá sau không làm thay đổi công đã chấm.',
      side: 'top',
    },
  ],
};

const projects: TourDef = {
  id: 'projects',
  title: 'Công trình',
  screen: 'Công trình',
  summary: 'Danh sách công trình, tiến độ so kế hoạch, còn phải thu; tạo công trình mới.',
  routes: ['/projects'],
  perms: ['project.view'],
  steps: [
    {
      target: 'projects-filter',
      route: '/projects',
      title: 'Lọc công trình',
      body: 'Mặc định hiện các công trình đang mở: lập dự toán, đang thi công, đã bàn giao còn bảo hành. Tìm theo mã, tên, chủ đầu tư, địa chỉ; bật Chỉ công trình trễ tiến độ để xem chỗ cần đôn đốc.',
      side: 'bottom',
    },
    {
      target: 'projects-list',
      optional: true,
      title: 'Danh sách công trình',
      body: 'Mỗi dòng có giá trị hợp đồng, tiến độ theo giá trị thực hiện với vạch kế hoạch tới hôm nay, số còn phải thu và số phát sinh đang chờ duyệt. Bấm vào để mở chi tiết.',
      side: 'top',
    },
    {
      target: 'projects-new',
      optional: true,
      title: 'Công trình mới',
      body: 'Ghi chủ đầu tư, địa chỉ, thời gian dự kiến, tỷ lệ giữ lại bảo hành và thời hạn bảo hành. Công trình mới ở trạng thái lập dự toán.',
      side: 'left',
    },
    {
      title: 'Một công trình đi qua các bước',
      body: 'Lập dự toán (giai đoạn, hạng mục, định mức vật tư, mốc thanh toán) → khởi công chốt dự toán gốc → ghi khối lượng, nhật ký, ảnh, xuất vật tư, chấm công, thầu phụ, chi phí → nghiệm thu giai đoạn, đề nghị thanh toán, thu tiền → phát sinh phải được duyệt → bàn giao → giải tỏa giữ lại → quyết toán.',
    },
  ],
};

const projectDetail: TourDef = {
  id: 'project-detail',
  title: 'Chi tiết công trình',
  screen: 'Chi tiết công trình',
  summary: 'Thao tác vòng đời, số liệu chính và các thẻ dự toán, hiện trường, vật tư, nhân công, chi phí, thu tiền, phát sinh, lịch sử.',
  // Màn chi tiết (/projects/<mã>): chỉ chạy từ nút ❓ khi đang mở một công trình, không nằm trong hành trình đầy đủ
  routes: ['/projects/'],
  perms: ['project.view'],
  steps: [
    {
      target: 'project-actions',
      title: 'Thao tác của công trình',
      body: 'Sửa thông tin (sau khởi công phải ghi lý do), Khởi công, Hoàn thành bàn giao, Quyết toán, Hủy và In bảng tổng hợp. Nút hiện theo trạng thái công trình và quyền của bạn.',
      side: 'bottom',
    },
    {
      target: 'project-stats',
      title: 'Số liệu chính',
      body: 'Giá trị hợp đồng sau phát sinh, tiến độ thực hiện so kế hoạch, đã thu và còn phải thu, lãi tạm tính bằng giá trị thực hiện trừ chi phí thực tế (chỉ người được xem chi phí mới thấy).',
      side: 'bottom',
    },
    {
      target: 'project-tabs',
      title: 'Các thẻ',
      body: 'Dự toán & tiến độ có thanh kế hoạch và nghiệm thu giai đoạn; Hiện trường ghi khối lượng, nhật ký, ảnh; Vật tư so định mức và hao hụt; Nhân công chấm công, trả công; Thầu phụ & chi phí; Thu tiền & mốc; Phát sinh; Lịch sử mọi thao tác.',
      side: 'bottom',
    },
  ],
};

const attendance: TourDef = {
  id: 'attendance',
  title: 'Chấm công',
  screen: 'Chấm công',
  summary: 'Chấm công cả đội trong ngày, bảng chấm công theo kỳ.',
  routes: ['/attendance'],
  perms: ['labor.attend'],
  steps: [
    {
      target: 'attendance-entry',
      route: '/attendance',
      optional: true,
      title: 'Chấm công hôm nay',
      body: 'Chọn công trình đang thi công, chọn hạng mục nếu cần, rồi bấm 0,5 / 1 / 1,5 công cho từng người hoặc cả đội 1 công. Mỗi người tối đa 1,5 công một ngày cộng mọi công trình; không chấm ngày tương lai.',
      side: 'bottom',
    },
    {
      target: 'attendance-filter',
      title: 'Bảng chấm công',
      body: 'Lọc theo công trình và khoảng ngày để xem tổng công theo người và từng lần chấm. Chấm nhầm thì xóa ở thẻ Nhân công của công trình, bắt buộc ghi lý do.',
      side: 'bottom',
    },
  ],
};

const shift: TourDef = {
  id: 'shift',
  title: 'Ca quỹ',
  screen: 'Ca quỹ',
  summary: 'Mở ca, tiền mặt dự kiến, đóng ca đối soát chênh lệch.',
  routes: ['/shift'],
  perms: ['shift.manage'],
  steps: [
    {
      target: 'shift-open',
      route: '/shift',
      optional: true,
      title: 'Mở ca',
      body: 'Nhập tiền mặt đầu ca. Các khoản thu, hoàn tiền và chi tiền mặt (thầu phụ, trả công, chi phí) trong ca được cộng vào ca này.',
      side: 'bottom',
    },
    {
      target: 'shift-current',
      optional: true,
      title: 'Trong ca và đóng ca',
      body: 'Tiền mặt dự kiến = đầu ca + thu − hoàn − chi tiền mặt. Cuối ca đếm tiền thực tế, phần mềm ghi chênh lệch.',
      side: 'bottom',
    },
    {
      target: 'shift-history',
      title: 'Các ca trước',
      body: 'Lịch sử ca với tiền dự kiến, tiền đếm thực tế và chênh lệch.',
      side: 'top',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Báo cáo',
  screen: 'Báo cáo',
  summary: 'Dự toán so thực tế, tiến độ, lãi công trình, công nợ, dòng tiền, vật tư; xuất Excel.',
  routes: ['/reports'],
  perms: ['report.view'],
  steps: [
    {
      target: 'reports-stats',
      route: '/reports',
      title: 'Số liệu kỳ',
      body: 'Chọn khoảng ngày. Thu, chi và dòng tiền ròng trong kỳ; lãi lũy kế các công trình; còn phải thu, giữ lại bảo hành và còn phải trả.',
      side: 'bottom',
    },
    {
      target: 'reports-projects',
      optional: true,
      title: 'Từng công trình',
      body: 'Giá trị hợp đồng, chi phí dự toán, giá trị thực hiện, chi phí thực tế, lãi, tiến độ so kế hoạch và thu chi trong kỳ. Bên dưới là công nợ theo đối tượng, dòng tiền theo ngày và vật tư đã xuất.',
      side: 'top',
    },
    {
      target: 'reports-export',
      title: 'Xuất Excel',
      body: 'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.',
      side: 'left',
    },
  ],
};

const audit: TourDef = {
  id: 'audit',
  title: 'Nhật ký thao tác',
  screen: 'Nhật ký thao tác',
  summary: 'Ai sửa, hủy, duyệt, thu, chi, lúc nào, lý do gì.',
  routes: ['/audit'],
  perms: ['audit.view'],
  steps: [
    {
      target: 'audit-filter',
      route: '/audit',
      title: 'Lọc nhật ký',
      body: 'Chọn khoảng ngày và loại thao tác: hủy, thu tiền, hoàn tiền, sửa, kho, hiện trường, phát sinh. Mỗi dòng có người làm, giờ, lý do và chi tiết trước sau.',
      side: 'bottom',
    },
    {
      target: 'audit-export',
      title: 'Xuất Excel',
      body: 'Tải nhật ký về máy để lưu trữ hoặc đối chiếu.',
      side: 'left',
    },
  ],
};

const users: TourDef = {
  id: 'users',
  title: 'Nhân viên',
  screen: 'Nhân viên',
  summary: 'Tài khoản và vai trò: quản lý dự án, chỉ huy trưởng, thủ kho, đội trưởng, kế toán.',
  routes: ['/users'],
  perms: ['users.manage'],
  steps: [
    {
      target: 'users-new',
      route: '/users',
      title: 'Thêm tài khoản',
      body: 'Mỗi người một tài khoản để nhật ký ghi đúng người làm. Vai trò quyết định màn và thao tác được dùng, máy chủ kiểm tra lại mọi thao tác.',
      side: 'left',
    },
    {
      target: 'users-list',
      optional: true,
      title: 'Danh sách tài khoản',
      body: 'Sửa vai trò, đặt lại mật khẩu hoặc khóa tài khoản người đã nghỉ (không xóa để giữ lịch sử).',
      side: 'top',
    },
  ],
};

export const TOURS: TourDef[] = [welcome, dashboard, shop, items, crews, projects, projectDetail, attendance, shift, reports, audit, users];

/**
 * Hành trình đầy đủ theo thứ tự công việc: chuẩn bị (thông tin, vật tư & kho, đội & công nhân) → công trình
 * → chấm công → ca quỹ → báo cáo → nhật ký → nhân viên. Màn không có quyền thì tự bỏ qua.
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn, từ khai báo vật tư, đội thi công tới lập dự toán công trình, chấm công, thu chi, báo cáo và kiểm soát.',
  tourIds: ['welcome', 'dashboard', 'shop', 'items', 'crews', 'projects', 'attendance', 'shift', 'reports', 'audit', 'users'],
  autoStartRoles: ['owner'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho chủ thầu, xem CHECKLIST_PERM). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'shop-info', title: 'Điền thông tin đơn vị', tourId: 'shop', fact: 'shopInfo' },
  { id: 'items', title: 'Khai báo vật tư và tồn kho', tourId: 'items', fact: 'hasItem' },
  { id: 'crews', title: 'Khai báo đội và công nhân', tourId: 'crews', fact: 'hasWorker' },
  { id: 'first-project', title: 'Lập dự toán công trình đầu tiên', tourId: 'projects', fact: 'hasProject' },
  { id: 'first-attendance', title: 'Chấm công lần đầu', tourId: 'attendance', fact: 'hasAttendance' },
  { id: 'reports', title: 'Xem báo cáo', tourId: 'reports', events: ['visit:/reports'] },
];

/** Quyền cần có để thấy checklist người mới (chủ thầu). */
export const CHECKLIST_PERM = 'settings.manage';
