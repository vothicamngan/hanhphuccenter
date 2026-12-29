<?php
/**
 * Plugin Name: Hạnh Phúc Center
 * Description: Quản lý học viên, lớp học, học phí, tiếp nhận, nhân sự và chấm công.
 * Version: 1.0.5
 * Requires at least: 6.2
 * Requires PHP: 8.1
 * Text Domain: hanh-phuc-center
 */
if (!defined('ABSPATH')) { exit; }
require_once __DIR__ . '/entrance-test-api.php';

final class HP_Center_Plugin {
    private const NS = 'hp-center/v1';
    private const VERSION = '1.0.10';
    private static function table(string $name): string { global $wpdb; return $wpdb->prefix . 'hpc_' . $name; }

    public static function activate(): void {
        self::add_roles();
        self::create_tables();
        update_option('hpc_db_version', self::VERSION);
    }

    private static function add_roles(): void {
        add_role('hp_center_admin', 'Hạnh Phúc Center — Admin', ['read' => true, 'hpc_access_center' => true, 'hpc_manage_users' => true]);
        add_role('hp_manager', 'Hạnh Phúc Center — Quản lý', ['read' => true, 'hpc_access_center' => true]);
        add_role('hp_cashier', 'Hạnh Phúc Center — Thu ngân', ['read' => true, 'hpc_access_center' => true]);
        add_role('hp_teacher', 'Hạnh Phúc Center — Giáo viên', ['read' => true, 'hpc_access_center' => true]);
        $administrator = get_role('administrator');
        if ($administrator) { $administrator->add_cap('hpc_access_center'); $administrator->add_cap('hpc_manage_users'); }
    }

    private static function create_tables(): void {
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        $collate = $wpdb->get_charset_collate();
        $t = fn(string $name): string => self::table($name);
        $sql = [];
        $sql[] = "CREATE TABLE " . $t('student_code_sequence') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, PRIMARY KEY  (id)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('employee_code_sequence') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, PRIMARY KEY  (id)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('employees') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, code varchar(64) NOT NULL, full_name varchar(255) NOT NULL, phone varchar(64) NOT NULL DEFAULT '', position varchar(255) NOT NULL DEFAULT '', specialty varchar(255) NOT NULL DEFAULT '', status varchar(32) NOT NULL DEFAULT 'active', created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), UNIQUE KEY code (code), KEY status (status)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('students') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, code varchar(64) NOT NULL, full_name varchar(255) NOT NULL, phone varchar(64) NOT NULL DEFAULT '', guardian_name varchar(255) NOT NULL DEFAULT '', guardian_phone varchar(64) NOT NULL DEFAULT '', status varchar(32) NOT NULL DEFAULT 'active', note varchar(2000) NOT NULL DEFAULT '', created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), UNIQUE KEY code (code), KEY status (status)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('center_users') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, wp_user_id bigint(20) unsigned NOT NULL, email varchar(320) NOT NULL, full_name varchar(255) NOT NULL DEFAULT '', role varchar(32) NOT NULL DEFAULT 'manager', employee_id bigint(20) unsigned NULL, status varchar(32) NOT NULL DEFAULT 'active', created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), UNIQUE KEY wp_user_id (wp_user_id), UNIQUE KEY email (email), UNIQUE KEY employee_id (employee_id)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('courses') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, name varchar(255) NOT NULL, category varchar(255) NOT NULL DEFAULT 'Tin học', duration_months int NOT NULL DEFAULT 3, billing_unit varchar(16) NOT NULL DEFAULT 'month', lesson_count int NOT NULL DEFAULT 0, tuition bigint(20) NOT NULL DEFAULT 0, status varchar(32) NOT NULL DEFAULT 'active', PRIMARY KEY  (id), KEY status (status)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('center_classes') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, code varchar(64) NOT NULL, name varchar(255) NOT NULL, course_name varchar(255) NOT NULL, teacher_id bigint(20) unsigned NULL, care_employee_id bigint(20) unsigned NULL, room varchar(255) NOT NULL DEFAULT '', schedule varchar(255) NOT NULL DEFAULT '', start_time varchar(32) NOT NULL DEFAULT '', end_time varchar(32) NOT NULL DEFAULT '', capacity int NOT NULL DEFAULT 15, status varchar(32) NOT NULL DEFAULT 'active', created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), UNIQUE KEY code (code), KEY status (status), KEY teacher_id (teacher_id), KEY care_employee_id (care_employee_id)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('student_enrollments') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, student_id bigint(20) unsigned NOT NULL, class_id bigint(20) unsigned NOT NULL, status varchar(32) NOT NULL DEFAULT 'active', enrolled_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), UNIQUE KEY student_class_unique (student_id,class_id), KEY class_id (class_id), KEY status (status)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('tuition_records') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, student_id bigint(20) unsigned NOT NULL, course_id bigint(20) unsigned NOT NULL, class_id bigint(20) unsigned NULL, paid_by varchar(320) NULL, paid_by_name varchar(255) NULL, base_amount bigint(20) NOT NULL, discount_type varchar(16) NOT NULL DEFAULT 'fixed', discount_value bigint(20) NOT NULL DEFAULT 0, discount_amount bigint(20) NOT NULL DEFAULT 0, final_amount bigint(20) NOT NULL, status varchar(16) NOT NULL DEFAULT 'unpaid', note varchar(1000) NOT NULL DEFAULT '', paid_at datetime NULL, created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), KEY student_id (student_id), KEY course_id (course_id), KEY class_id (class_id), KEY status (status)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('student_admissions') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, student_id bigint(20) unsigned NOT NULL, course_id bigint(20) unsigned NOT NULL, referrer_employee_id bigint(20) unsigned NULL, commission_percent decimal(5,2) NOT NULL DEFAULT 0, status varchar(32) NOT NULL DEFAULT 'waiting_test', tuition_record_id bigint(20) unsigned NULL, class_id bigint(20) unsigned NULL, tested_at datetime NULL, assigned_at datetime NULL, created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), KEY student_id (student_id), KEY course_id (course_id), KEY status (status), KEY tuition_record_id (tuition_record_id)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('staff_attendance') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, employee_id bigint(20) unsigned NOT NULL, work_date date NOT NULL, shift_name varchar(64) NOT NULL DEFAULT 'Ca chính', status varchar(32) NOT NULL, late_minutes int NOT NULL DEFAULT 0, note varchar(2000) NOT NULL DEFAULT '', recorded_by varchar(255) NOT NULL, recorded_by_name varchar(255) NOT NULL, updated_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), UNIQUE KEY staff_attendance_employee_date_shift_unique (employee_id,work_date,shift_name), KEY work_date (work_date)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('class_program_sessions') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, class_id bigint(20) unsigned NOT NULL, session_number int NOT NULL, title varchar(255) NOT NULL, content text NOT NULL, class_review varchar(2000) NOT NULL DEFAULT '', lesson_date date NULL, created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), UNIQUE KEY class_session_unique (class_id,session_number), KEY class_id (class_id), KEY lesson_date (lesson_date)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('student_session_reviews') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, session_id bigint(20) unsigned NOT NULL, student_id bigint(20) unsigned NOT NULL, attendance_status varchar(32) NOT NULL DEFAULT 'present', score decimal(5,2) NULL, comment varchar(2000) NOT NULL DEFAULT '', reviewed_by varchar(320) NOT NULL, updated_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), UNIQUE KEY session_student_unique (session_id,student_id), KEY student_id (student_id)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('center_books') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, title varchar(255) NOT NULL, code varchar(64) NOT NULL DEFAULT '', publisher varchar(255) NOT NULL DEFAULT '', stock int NOT NULL DEFAULT 0, cost_price bigint(20) NOT NULL DEFAULT 0, sale_price bigint(20) NOT NULL DEFAULT 0, status varchar(32) NOT NULL DEFAULT 'active', created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), KEY status (status)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('book_sales') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, book_id bigint(20) unsigned NOT NULL, student_id bigint(20) unsigned NULL, quantity int NOT NULL, unit_price bigint(20) NOT NULL, sold_by varchar(320) NOT NULL, sold_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), KEY book_id (book_id), KEY sold_at (sold_at)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('book_receipts') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, book_id bigint(20) unsigned NOT NULL, quantity int NOT NULL, unit_cost bigint(20) NOT NULL DEFAULT 0, received_on date NOT NULL, note varchar(500) NOT NULL DEFAULT '', received_by varchar(320) NOT NULL, created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), KEY book_date (book_id,received_on)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('office_supplies') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, code varchar(64) NOT NULL DEFAULT '', name varchar(255) NOT NULL, unit varchar(32) NOT NULL DEFAULT 'cái', stock int NOT NULL DEFAULT 0, status varchar(32) NOT NULL DEFAULT 'active', created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), KEY status (status)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('office_supply_receipts') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, item_id bigint(20) unsigned NOT NULL, quantity int NOT NULL, unit_cost bigint(20) NOT NULL DEFAULT 0, received_on date NOT NULL, received_by varchar(320) NOT NULL, created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), KEY item_date (item_id,received_on)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('office_supply_issues') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, item_id bigint(20) unsigned NOT NULL, quantity int NOT NULL, issued_on date NOT NULL, recipient varchar(255) NOT NULL DEFAULT '', issued_by varchar(320) NOT NULL, created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), KEY item_date (item_id,issued_on)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('work_assignments') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, employee_id bigint(20) unsigned NOT NULL, class_id bigint(20) unsigned NULL, work_date date NOT NULL, start_time time NOT NULL, end_time time NOT NULL, assignment_type varchar(24) NOT NULL, note varchar(1000) NOT NULL DEFAULT '', assigned_by varchar(320) NOT NULL, created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), KEY employee_date (employee_id,work_date), KEY class_id (class_id), KEY work_date (work_date)) {$collate};";
        $sql[] = "CREATE TABLE " . $t('center_role_permissions') . " (role varchar(32) NOT NULL, permissions_json longtext NOT NULL, updated_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (role)) {$collate};";
        foreach ($sql as $statement) { dbDelta($statement); }
        HP_Entrance_Test_Api::ensure_schema();
    }

    public static function init(): void {
        add_shortcode('hanh_phuc_center', [self::class, 'shortcode']);
        add_action('rest_api_init', [self::class, 'register_routes']);
        add_action('admin_init', [self::class, 'maybe_upgrade']);
        add_action('wp_enqueue_scripts', [self::class, 'enqueue_for_shortcode']);
    }

    public static function enqueue_for_shortcode(): void {
        if (!is_singular()) return;
        global $post;
        if ($post && has_shortcode((string)$post->post_content, 'hanh_phuc_center')) self::enqueue_assets();
    }

    private static function enqueue_assets(): void {
        wp_enqueue_script('hp-center-app', plugins_url('assets/main.js', __FILE__), [], self::VERSION, true);
        wp_enqueue_style('hp-center-app', plugins_url('assets/style.css', __FILE__), [], self::VERSION);
    }

    public static function maybe_upgrade(): void {
        if (get_option('hpc_db_version') !== self::VERSION && current_user_can('manage_options')) {
            self::add_roles(); self::create_tables(); update_option('hpc_db_version', self::VERSION);
        }
    }

    public static function shortcode(): string {
        if (!is_user_logged_in()) {
            return '<div class="hpc-login-message"><h2>Hạnh Phúc Center</h2><p>Đăng nhập WordPress để tiếp tục.</p><a class="button button-primary" href="' . esc_url(wp_login_url(get_permalink())) . '">Đăng nhập</a></div>';
        }
        nocache_headers();
        $access = self::current_access();
        if (is_wp_error($access)) return '<div class="hpc-login-message"><h2>Chưa được cấp quyền</h2><p>' . esc_html($access->get_error_message()) . '</p></div>';
        self::enqueue_assets();
        wp_localize_script('hp-center-app', 'HP_CENTER_BOOTSTRAP', [
            'userName' => $access['user']->display_name,
            'userEmail' => $access['user']->user_email,
            'role' => $access['role'],
            'permissions' => $access['permissions'],
            'employeeId' => $access['employeeId'],
            'signOutHref' => wp_logout_url(get_permalink()),
        ]);
        wp_localize_script('hp-center-app', 'HP_CENTER_CONFIG', [
            'restUrl' => untrailingslashit(rest_url(self::NS)),
            'nonce' => wp_create_nonce('wp_rest'),
            'logoUrl' => plugins_url('assets/logo-mark.png', __FILE__),
        ]);
        return '<div class="hpc-app"><div id="center-app"></div></div>';
    }

    private static function current_access(): array|WP_Error {
        $user = wp_get_current_user();
        if (!$user || !$user->exists()) return new WP_Error('hpc_login_required', 'Vui lòng đăng nhập WordPress.', ['status' => 401]);
        $roles = (array)$user->roles;
        $role = in_array('administrator', $roles, true) || in_array('hp_center_admin', $roles, true) ? 'admin'
            : (in_array('hp_manager', $roles, true) ? 'manager' : (in_array('hp_cashier', $roles, true) ? 'cashier' : (in_array('hp_teacher', $roles, true) ? 'teacher' : '')));
        if ($role === '' || get_user_meta($user->ID, '_hpc_status', true) === 'inactive') return new WP_Error('hpc_forbidden', 'Tài khoản WordPress này chưa được cấp quyền Hạnh Phúc Center hoặc đã bị khóa.', ['status' => 403]);
        $employeeId = (int)get_user_meta($user->ID, '_hpc_employee_id', true);
        if ($role === 'teacher' && !$employeeId) return new WP_Error('hpc_teacher_unlinked', 'Tài khoản giáo viên chưa được liên kết với hồ sơ nhân sự.', ['status' => 403]);
        return ['user' => $user, 'role' => $role, 'employeeId' => $employeeId ?: null, 'permissions' => self::permissions_for_role($role)];
    }

    public static function register_routes(): void {
        $resources = ['dashboard','students','employees','classes','courses','users','permissions','tuition','admissions','attendance','attendance/report','class-program','class-roll','books','supplies','reports/revenue','reports/admissions','work-assignments','entrance-exams','entrance-tests'];
        foreach ($resources as $resource) {
            register_rest_route(self::NS, '/' . $resource, [
                'methods' => $resource === 'entrance-exams' ? ['GET','POST','PATCH','DELETE'] : ['GET','POST','PATCH'],
                'callback' => [self::class, 'api'],
                'permission_callback' => [self::class, 'rest_permission'],
            ]);
        }
    }

    public static function rest_permission(): bool|WP_Error {
        $access = self::current_access();
        return is_wp_error($access) ? $access : true;
    }

    private static function deny(string $message, int $status = 400): WP_Error { return new WP_Error('hpc_request_error', $message, ['status' => $status]); }
    private static function allowed(array $access, array $roles): bool { return in_array($access['role'], $roles, true); }
    private static function permission_keys(): array { return ['dashboard.view','students.view','students.manage','employees.view','employees.manage','classes.view','classes.manage','courses.view','courses.manage','program.view','program.manage','attendance.view','attendance.manage','attendance.report','work_schedule.view','work_schedule.manage','reception.view','reception.manage','waiting_test.view','class_placement.view','class_placement.manage','entrance_exam.view','entrance_exam.manage','entrance_test.view','entrance_test.manage','tuition.view','tuition.manage','books.view','books.manage','books.sell','supplies.view','supplies.manage','supplies.receive','supplies.issue','revenue.view','users.manage']; }
    private static function permission_defaults(): array { $all=self::permission_keys();return ['admin'=>$all,'manager'=>array_values(array_diff($all,['users.manage'])),'cashier'=>['dashboard.view','students.view','employees.view','classes.view','courses.view','attendance.view','attendance.manage','attendance.report','tuition.view','tuition.manage','books.view','books.sell','revenue.view','reception.view','reception.manage','entrance_exam.view','entrance_test.view','entrance_test.manage'],'teacher'=>['students.view','classes.view','courses.view','attendance.view','attendance.report','program.view','program.manage','work_schedule.view','waiting_test.view','entrance_exam.view','entrance_test.view','entrance_test.manage']]; }
    private static function normalize_permissions(array $permissions): array { $keys=self::permission_keys();$selected=array_fill_keys(array_values(array_intersect($keys,$permissions)),true);unset($selected['users.manage']);$dependencies=['students.manage'=>['students.view'],'employees.manage'=>['employees.view'],'classes.manage'=>['classes.view','employees.view','courses.view'],'courses.manage'=>['courses.view'],'program.manage'=>['program.view','classes.view','students.view'],'attendance.manage'=>['attendance.view'],'work_schedule.manage'=>['work_schedule.view','employees.view','classes.view'],'reception.manage'=>['reception.view','students.view','classes.view','tuition.view','waiting_test.view','entrance_test.view','entrance_test.manage','class_placement.view','class_placement.manage'],'class_placement.manage'=>['class_placement.view','classes.view','students.view'],'entrance_exam.manage'=>['entrance_exam.view','courses.view'],'entrance_test.manage'=>['entrance_test.view','waiting_test.view'],'tuition.manage'=>['tuition.view','students.view','courses.view','classes.view'],'books.manage'=>['books.view'],'books.sell'=>['books.view','students.view'],'supplies.manage'=>['supplies.view'],'supplies.receive'=>['supplies.view'],'supplies.issue'=>['supplies.view']];foreach(array_keys($selected) as $key)foreach($dependencies[$key]??[] as $dependency)$selected[$dependency]=true;return array_values(array_filter($keys,fn($key)=>isset($selected[$key]))); }
    private static function permissions_for_role(string $role): array { $defaults=self::permission_defaults();if($role==='admin')return $defaults['admin'];$saved=get_option('hpc_role_permissions',[]);if(is_array($saved)&&array_key_exists($role,$saved)){$value=$saved[$role];$list=is_array($value)&&isset($value['permissions'])?$value['permissions']:$value;return self::normalize_permissions(is_array($list)?$list:[]);}return $defaults[$role]??[]; }
    private static function can(array $access,string $permission): bool { return $access['role']==='admin'||in_array($permission,$access['permissions']??[],true); }
    private static function required_permission(string $resource,string $method,array $body=[]): ?string { if($resource==='permissions'||$resource==='users')return 'users.manage';if($resource==='dashboard')return 'dashboard.view';if($resource==='students')return $method==='GET'?'students.view':'students.manage';if($resource==='employees')return $method==='GET'?'employees.view':'employees.manage';if($resource==='classes')return $method==='GET'?'classes.view':'classes.manage';if($resource==='courses')return $method==='GET'?'courses.view':'courses.manage';if($resource==='attendance/report')return 'attendance.report';if($resource==='attendance')return $method==='GET'?'attendance.view':'attendance.manage';if($resource==='tuition')return $method==='GET'?'tuition.view':'tuition.manage';if($resource==='admissions'){if($method==='GET'||($method==='PATCH'&&($body['action']??'')==='assign_class'))return null;return 'reception.manage';}if($resource==='entrance-exams')return $method==='GET'?'entrance_exam.view':'entrance_exam.manage';if($resource==='entrance-tests')return $method==='GET'?'entrance_test.view':'entrance_test.manage';if($resource==='class-program'||$resource==='class-roll')return $method==='GET'?'program.view':'program.manage';if($resource==='books')return $method==='GET'?'books.view':($method==='POST'&&($body['action']??'')==='sell'?'books.sell':'books.manage');if($resource==='supplies')return $method==='GET'?'supplies.view':(($body['action']??'')==='receive'?'supplies.receive':(($body['action']??'')==='issue'?'supplies.issue':'supplies.manage'));if($resource==='reports/revenue')return 'revenue.view';if($resource==='reports/admissions')return 'reception.view';if($resource==='work-assignments')return $method==='GET'?'work_schedule.view':'work_schedule.manage';return null; }
    private static function table_sql(string $name): string { return '`' . esc_sql(self::table($name)) . '`'; }
    private static function rows(string $sql, array $args = []): array { global $wpdb; return $wpdb->get_results($args ? $wpdb->prepare($sql, $args) : $sql, ARRAY_A) ?: []; }
    private static function row(string $sql, array $args = []): ?array { global $wpdb; $value = $wpdb->get_row($args ? $wpdb->prepare($sql, $args) : $sql, ARRAY_A); return $value ?: null; }
    private static function query(string $sql, array $args = []): int|false { global $wpdb; return $wpdb->query($args ? $wpdb->prepare($sql, $args) : $sql); }
    private static function text(array $body, string $key, string $default = ''): string { return sanitize_text_field(trim((string)($body[$key] ?? $default))); }
    private static function next_code(string $sequence, string $table, string $prefix): string {
        global $wpdb;
        $wpdb->query('INSERT INTO ' . self::table_sql($sequence) . ' () VALUES ()');
        $counter = (int)$wpdb->insert_id;
        $existing = (int)$wpdb->get_var('SELECT COALESCE(MAX(CAST(SUBSTRING(code,4) AS UNSIGNED)),0) FROM ' . self::table_sql($table));
        return $prefix . '-' . str_pad((string)max($counter, $existing + 1), 6, '0', STR_PAD_LEFT);
    }
    private static function fail_if_db_error(): ?WP_Error {
        global $wpdb;
        if ($wpdb->last_error !== '') { error_log('Hạnh Phúc Center database error: ' . $wpdb->last_error); return self::deny('Không thể lưu dữ liệu. Hãy kiểm tra cấu hình database.', 500); }
        return null;
    }

    public static function api(WP_REST_Request $request): mixed {
        $access = self::current_access();
        if (is_wp_error($access)) return $access;
        $route = preg_replace('#^/' . preg_quote(self::NS, '#') . '/?#', '', $request->get_route());
        $method = strtoupper($request->get_method());
        $body = $request->get_json_params();
        $body = is_array($body) ? $body : [];
        $permission=self::required_permission($route,$method,$body);
        if($permission!==null&&!self::can($access,$permission))return self::deny('Vai trò của bạn chưa được cấp quyền cho chức năng này.',403);
        try {
            if ($route === 'permissions') return self::permissions_api($access,$method,$body);
            if ($route === 'dashboard' && $method === 'GET') return self::dashboard($access);
            if ($route === 'students') return self::students($access, $method, $body);
            if ($route === 'employees') return self::employees($access, $method, $body);
            if ($route === 'classes') return self::classes($access, $method, $body);
            if ($route === 'courses') return self::courses($access, $method, $body);
            if ($route === 'attendance') return self::attendance($access, $method, $body, $request);
            if ($route === 'attendance/report' && $method === 'GET') return self::attendance_report($access, $request);
            if ($route === 'users') return self::users($access, $method, $body);
            if ($route === 'tuition') return self::tuition($access, $method, $body);
            if ($route === 'admissions') return self::admissions($access, $method, $body);
            if ($route === 'class-program') return self::class_program($access,$method,$body,$request);
            if ($route === 'class-roll') return self::class_roll($access,$method,$body,$request);
            if ($route === 'books') return self::books($access,$method,$body,$request);
            if ($route === 'supplies') return self::supplies($access,$method,$body,$request);
            if ($route === 'reports/revenue' && $method === 'GET') return self::revenue_report($access,$request);
            if ($route === 'reports/admissions' && $method === 'GET') return self::admissions_report($access,$request);
            if ($route === 'work-assignments') return self::work_assignments($access,$method,$body,$request);
            if ($route === 'entrance-exams') return HP_Entrance_Test_Api::exams($access,$method,$body,$request);
            if ($route === 'entrance-tests') return HP_Entrance_Test_Api::tests($access,$method,$body,$request);
        } catch (Throwable $error) {
            error_log('Hạnh Phúc Center API error: ' . $error->getMessage());
            return self::deny('Không thể xử lý yêu cầu. Vui lòng kiểm tra dữ liệu và thử lại.', 500);
        }
        return self::deny('Không tìm thấy API hoặc phương thức không được hỗ trợ.', 404);
    }

    private static function class_roll(array $access,string $method,array $body,WP_REST_Request $request): mixed {
        $sessionsTable=self::table_sql('class_program_sessions');$classes=self::table_sql('center_classes');$enroll=self::table_sql('student_enrollments');$students=self::table_sql('students');$reviews=self::table_sql('student_session_reviews');
        $date=$method==='GET'?(string)$request->get_param('date'):self::text($body,'date');
        if(!preg_match('/^\d{4}-\d{2}-\d{2}$/',$date))return self::deny('Ngày học không hợp lệ.');
        $teacher=$access['role']==='teacher';
        if($method==='GET'){
            $sql="SELECT s.id AS sessionId,s.session_number AS sessionNumber,s.title,c.id AS classId,c.code,c.name,c.room,c.start_time AS startTime,c.end_time AS endTime,c.capacity FROM $sessionsTable s JOIN $classes c ON c.id=s.class_id WHERE s.lesson_date=%s AND c.status='active'";
            $sessionRows=$teacher?self::rows($sql.' AND c.teacher_id=%d ORDER BY c.start_time,c.name,s.session_number',[$date,$access['employeeId']]):self::rows($sql.' ORDER BY c.start_time,c.name,s.session_number',[$date]);
            if(!$sessionRows)return ['date'=>$date,'classes'=>[]];
            $classIds=array_values(array_unique(array_map(fn($row)=>(int)$row['classId'],$sessionRows)));
            $sessionIds=array_map(fn($row)=>(int)$row['sessionId'],$sessionRows);
            $studentRows=self::rows("SELECT e.class_id AS classId,st.id,st.code,st.full_name AS fullName FROM $enroll e JOIN $students st ON st.id=e.student_id WHERE e.status='active' AND e.class_id IN (".implode(',',array_fill(0,count($classIds),'%d')).") ORDER BY st.full_name",$classIds);
            $reviewRows=self::rows("SELECT session_id AS sessionId,student_id AS studentId,attendance_status AS attendanceStatus FROM $reviews WHERE session_id IN (".implode(',',array_fill(0,count($sessionIds),'%d')).")",$sessionIds);
            $result=[];
            foreach($sessionRows as $session){
                $people=[];
                foreach($studentRows as $student){
                    if((int)$student['classId']!==(int)$session['classId'])continue;
                    $status='';
                    foreach($reviewRows as $review)if((int)$review['sessionId']===(int)$session['sessionId']&&(int)$review['studentId']===(int)$student['id'])$status=(string)$review['attendanceStatus'];
                    $people[]=['id'=>(int)$student['id'],'code'=>$student['code'],'fullName'=>$student['fullName'],'status'=>$status];
                }
                $session['startTime']=substr((string)$session['startTime'],0,5);$session['endTime']=substr((string)$session['endTime'],0,5);$session['students']=$people;$result[]=$session;
            }
            return ['date'=>$date,'classes'=>$result];
        }
        if($method!=='POST')return self::deny('Phương thức không được hỗ trợ.',405);
        $entries=$body['entries']??[];if(!is_array($entries)||!$entries)return self::deny('Chưa có sĩ số để lưu.');
        global $wpdb;$wpdb->query('START TRANSACTION');
        foreach($entries as $entry){
            $sessionId=(int)($entry['sessionId']??0);$studentId=(int)($entry['studentId']??0);$status=self::text($entry,'status');
            if(!$sessionId||!$studentId||!in_array($status,['present','absent'],true)){$wpdb->query('ROLLBACK');return self::deny('Sĩ số cần buổi học, học viên và trạng thái có mặt hoặc vắng.');}
            $session=$teacher?self::row("SELECT s.class_id AS classId FROM $sessionsTable s JOIN $classes c ON c.id=s.class_id WHERE s.id=%d AND s.lesson_date=%s AND c.status='active' AND c.teacher_id=%d",[$sessionId,$date,$access['employeeId']]):self::row("SELECT s.class_id AS classId FROM $sessionsTable s JOIN $classes c ON c.id=s.class_id WHERE s.id=%d AND s.lesson_date=%s AND c.status='active'",[$sessionId,$date]);
            if(!$session){$wpdb->query('ROLLBACK');return self::deny('Buổi học không thuộc ngày đã chọn.',404);}
            if(!self::row("SELECT id FROM $enroll WHERE student_id=%d AND class_id=%d AND status='active'",[$studentId,$session['classId']])){$wpdb->query('ROLLBACK');return self::deny('Học viên chưa được xếp vào lớp này.',409);}
            self::query("INSERT INTO $reviews (session_id,student_id,attendance_status,comment,reviewed_by) VALUES (%d,%d,%s,'',%s) ON DUPLICATE KEY UPDATE attendance_status=VALUES(attendance_status),reviewed_by=VALUES(reviewed_by),updated_at=CURRENT_TIMESTAMP",[$sessionId,$studentId,$status,$access['user']->user_email]);
        }
        $wpdb->query('COMMIT');
        return ['ok'=>true,'saved'=>count($entries)];
    }

    private static function work_assignments(array $access,string $method,array $body,WP_REST_Request $request): mixed {
        $assignments=self::table_sql('work_assignments');$employees=self::table_sql('employees');$classes=self::table_sql('center_classes');
        if($method==='GET'){$month=(string)$request->get_param('month');$sql="SELECT w.id,w.employee_id AS employeeId,e.full_name AS employeeName,e.position,w.class_id AS classId,c.name AS className,w.work_date AS workDate,w.start_time AS startTime,w.end_time AS endTime,w.assignment_type AS assignmentType,w.note FROM $assignments w JOIN $employees e ON e.id=w.employee_id LEFT JOIN $classes c ON c.id=w.class_id";if($month!==''){if(!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/',$month))return self::deny('Tháng làm việc không hợp lệ.');$start=$month.'-01';$end=gmdate('Y-m-d',strtotime($start.' +1 month'));$rows=$access['role']==='teacher'?self::rows($sql.' WHERE w.employee_id=%d AND w.work_date>=%s AND w.work_date<%s ORDER BY w.work_date,w.start_time',[$access['employeeId'],$start,$end]):self::rows($sql.' WHERE w.work_date>=%s AND w.work_date<%s ORDER BY w.work_date,w.start_time,e.full_name',[$start,$end]);return ['assignments'=>$rows,'month'=>$month];}$date=(string)($request->get_param('date')?:current_time('Y-m-d'));if(!preg_match('/^\d{4}-\d{2}-\d{2}$/',$date))return self::deny('Ngày làm việc không hợp lệ.');$rows=$access['role']==='teacher'?self::rows($sql.' WHERE w.employee_id=%d AND w.work_date=%s ORDER BY w.start_time',[$access['employeeId'],$date]):self::rows($sql.' WHERE w.work_date=%s ORDER BY w.start_time,e.full_name',[$date]);return ['assignments'=>$rows,'date'=>$date];}
        $id=(int)($body['id']??0);
        if($method==='POST'&&isset($body['assignments'])&&is_array($body['assignments'])){$items=$body['assignments'];if(!$items)return self::deny('Hãy chọn ít nhất một ngày để phân công.');$prepared=[];foreach($items as $item){$employee=(int)($item['employeeId']??0);$class=(int)($item['classId']??0);$date=self::text($item,'workDate');$start=self::text($item,'startTime');$end=self::text($item,'endTime');$type=self::text($item,'assignmentType');$note=self::text($item,'note');if(!$employee||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$date)||!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/',$start)||!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/',$end)||$start>=$end||!in_array($type,['consulting','assistant','lead_teacher'],true))return self::deny('Kiểm tra nhân viên, ngày, giờ và loại công việc.');if(!self::row("SELECT id FROM $employees WHERE id=%d AND status='active'",[$employee]))return self::deny('Nhân viên không tồn tại hoặc đã ngừng hoạt động.');if($class&&!self::row("SELECT id FROM $classes WHERE id=%d AND status='active'",[$class]))return self::deny('Lớp học không tồn tại hoặc đã tạm ngưng.');if(self::row("SELECT id FROM $assignments WHERE employee_id=%d AND work_date=%s AND start_time<%s AND end_time>%s LIMIT 1",[$employee,$date,$end,$start]))return self::deny('Nhân viên đã có phân công trùng giờ vào ngày '.$date.'.',409);foreach($prepared as $existing)if($existing['employee_id']===$employee&&$existing['work_date']===$date&&$existing['start_time']<$end&&$existing['end_time']>$start)return self::deny('Các ngày được chọn có phân công trùng giờ vào ngày '.$date.'.',409);$prepared[]=['employee_id'=>$employee,'class_id'=>$class?:null,'work_date'=>$date,'start_time'=>$start,'end_time'=>$end,'assignment_type'=>$type,'note'=>$note,'assigned_by'=>$access['user']->user_email];}global $wpdb;$wpdb->query('START TRANSACTION');$ids=[];foreach($prepared as $data){$ok=$wpdb->insert(self::table('work_assignments'),$data);if($ok===false){$wpdb->query('ROLLBACK');return self::fail_if_db_error()?:self::deny('Không thể lưu lịch làm việc.',500);}$ids[]=(int)$wpdb->insert_id;}$wpdb->query('COMMIT');return new WP_REST_Response(['ids'=>$ids],201);}
        if($method==='PATCH'&&($body['action']??'')==='delete'){if(!$id)return self::deny('Thiếu lịch làm việc.');self::query("DELETE FROM $assignments WHERE id=%d",[$id]);return ['ok'=>true];}
        $employee=(int)($body['employeeId']??0);$class=(int)($body['classId']??0);$date=self::text($body,'workDate');$start=self::text($body,'startTime');$end=self::text($body,'endTime');$type=self::text($body,'assignmentType');$note=self::text($body,'note');if(!$employee||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$date)||!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/',$start)||!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/',$end)||$start>=$end||!in_array($type,['consulting','assistant','lead_teacher'],true))return self::deny('Kiểm tra nhân viên, ngày, giờ và loại công việc.');if(!self::row("SELECT id FROM $employees WHERE id=%d AND status='active'",[$employee]))return self::deny('Nhân viên không tồn tại hoặc đã ngừng hoạt động.');if($class&&!self::row("SELECT id FROM $classes WHERE id=%d AND status='active'",[$class]))return self::deny('Lớp học không tồn tại hoặc đã tạm ngưng.');if(self::row("SELECT id FROM $assignments WHERE employee_id=%d AND work_date=%s AND start_time<%s AND end_time>%s AND id<>%d LIMIT 1",[$employee,$date,$end,$start,$id]))return self::deny('Nhân viên đã có phân công trùng giờ trong ngày.',409);$data=['employee_id'=>$employee,'class_id'=>$class?:null,'work_date'=>$date,'start_time'=>$start,'end_time'=>$end,'assignment_type'=>$type,'note'=>$note];if($method==='POST'){$data['assigned_by']=$access['user']->user_email;$ok=$GLOBALS['wpdb']->insert(self::table('work_assignments'),$data);if($ok===false)return self::fail_if_db_error()?:self::deny('Không thể lưu lịch làm việc.',500);return new WP_REST_Response(['id'=>(int)$GLOBALS['wpdb']->insert_id],201);}if($method==='PATCH'&&$id){self::query("UPDATE $assignments SET employee_id=%d,class_id=IF(%d=0,NULL,%d),work_date=%s,start_time=%s,end_time=%s,assignment_type=%s,note=%s WHERE id=%d",[$employee,$class,$class,$date,$start,$end,$type,$note,$id]);return ['ok'=>true];}return self::deny('Phương thức không được hỗ trợ.',405);
    }

    private static function class_program(array $access, string $method, array $body, WP_REST_Request $request): array|WP_Error {
        $classes=self::table_sql('center_classes');$sessions=self::table_sql('class_program_sessions');$reviews=self::table_sql('student_session_reviews');$enroll=self::table_sql('student_enrollments');$studentsTable=self::table_sql('students');
        if($method==='GET'){$classId=(int)$request->get_param('classId');$class=self::row("SELECT id,teacher_id FROM $classes WHERE id=%d",[$classId]);if(!$class)return self::deny('Không tìm thấy lớp học.',404);if($access['role']==='teacher'&&(int)$class['teacher_id']!==(int)$access['employeeId'])return self::deny('Bạn không được xem lớp học này.',403);
            $program=self::rows("SELECT id,session_number AS sessionNumber,title,content,class_review AS classReview,lesson_date AS lessonDate FROM $sessions WHERE class_id=%d ORDER BY session_number",[$classId]);$students=self::rows("SELECT s.id,s.code,s.full_name AS fullName FROM $studentsTable s JOIN $enroll e ON e.student_id=s.id AND e.status='active' WHERE e.class_id=%d ORDER BY s.full_name",[$classId]);$ids=array_map(fn($r)=>(int)$r['id'],$program);$reviewRows=$ids?self::rows("SELECT id,session_id AS sessionId,student_id AS studentId,attendance_status AS attendanceStatus,score,comment,reviewed_by AS reviewedBy FROM $reviews WHERE session_id IN (".implode(',',array_fill(0,count($ids),'%d')).")",$ids):[];return ['sessions'=>$program,'students'=>$students,'reviews'=>$reviewRows];}
        $classId=(int)($body['classId']??0);$class=self::row("SELECT id,teacher_id FROM $classes WHERE id=%d",[$classId]);if(!$class)return self::deny('Không tìm thấy lớp học.',404);if($access['role']==='teacher'&&(int)$class['teacher_id']!==(int)$access['employeeId'])return self::deny('Bạn không được cập nhật lớp học này.',403);
        if($method==='PATCH'&&($body['action']??'')==='class_review'){if(!self::can($access,'program.manage'))return self::deny('Bạn không có quyền ghi đánh giá chung của lớp.',403);$sessionId=(int)($body['sessionId']??0);if(!self::row("SELECT id FROM $sessions WHERE id=%d AND class_id=%d",[$sessionId,$classId]))return self::deny('Không tìm thấy buổi học trong lớp này.',404);self::query("UPDATE $sessions SET class_review=%s WHERE id=%d AND class_id=%d",[self::text($body,'classReview'),$sessionId,$classId]);return ['ok'=>true];}
        if($method==='POST'){$number=(int)($body['sessionNumber']??0);$title=self::text($body,'title');$date=self::text($body,'lessonDate');if($number<1||!$title)return self::deny('Hãy nhập buổi học và tên nội dung.');$sql="INSERT INTO $sessions (class_id,session_number,title,content,lesson_date) VALUES (%d,%d,%s,%s,%s) ON DUPLICATE KEY UPDATE title=VALUES(title),content=VALUES(content),lesson_date=VALUES(lesson_date)";self::query($sql,[$classId,$number,$title,self::text($body,'content'),$date?:null]);return ['ok'=>true];}
        if($method==='PATCH'){$sessionId=(int)($body['sessionId']??0);$studentId=(int)($body['studentId']??0);if(!self::row("SELECT id FROM $sessions WHERE id=%d AND class_id=%d",[$sessionId,$classId])||!self::row("SELECT id FROM $enroll WHERE student_id=%d AND class_id=%d AND status='active'",[$studentId,$classId]))return self::deny('Học viên chưa được xếp vào lớp này.',409);$attendance=in_array($body['attendanceStatus']??'',['present','absent','makeup'],true)?$body['attendanceStatus']:'present';$score=($body['score']??'')===''?null:(float)$body['score'];if($score!==null&&($score<0||$score>10))return self::deny('Điểm đánh giá phải từ 0 đến 10.');$sql="INSERT INTO $reviews (session_id,student_id,attendance_status,score,comment,reviewed_by) VALUES (%d,%d,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE attendance_status=VALUES(attendance_status),score=VALUES(score),comment=VALUES(comment),reviewed_by=VALUES(reviewed_by),updated_at=CURRENT_TIMESTAMP";self::query($sql,[$sessionId,$studentId,$attendance,$score,self::text($body,'comment'),$access['user']->user_email]);return ['ok'=>true];}return self::deny('Phương thức không được hỗ trợ.',405);
    }

        return ['ok'=>true];
    }

    private static function supplies(array $access,string $method,array $body,WP_REST_Request $request): array|WP_Error {
        $items=self::table_sql('office_supplies');$receipts=self::table_sql('office_supply_receipts');$issues=self::table_sql('office_supply_issues');
        if($method==='GET'){$month=(string)$request->get_param('month');$monthly=[];if(preg_match('/^\d{4}-\d{2}$/',$month)){$start=$month.'-01';$end=gmdate('Y-m-d',strtotime($start.' +1 month'));$monthly=self::rows("SELECT i.id,i.code,i.name,i.unit,(COALESCE(rb.qty,0)-COALESCE(ib.qty,0)) AS opening,COALESCE(ri.qty,0) AS inbound,COALESCE(oi.qty,0) AS outbound FROM $items i LEFT JOIN (SELECT item_id,SUM(quantity) qty FROM $receipts WHERE received_on < %s GROUP BY item_id) rb ON rb.item_id=i.id LEFT JOIN (SELECT item_id,SUM(quantity) qty FROM $issues WHERE issued_on < %s GROUP BY item_id) ib ON ib.item_id=i.id LEFT JOIN (SELECT item_id,SUM(quantity) qty FROM $receipts WHERE received_on >= %s AND received_on < %s GROUP BY item_id) ri ON ri.item_id=i.id LEFT JOIN (SELECT item_id,SUM(quantity) qty FROM $issues WHERE issued_on >= %s AND issued_on < %s GROUP BY item_id) oi ON oi.item_id=i.id HAVING opening<>0 OR inbound<>0 OR outbound<>0 ORDER BY i.name",[$start,$start,$start,$end,$start,$end]);}return ['items'=>self::rows("SELECT id,code,name,unit,stock,status FROM $items ORDER BY name"),'receipts'=>self::rows("SELECT r.id,r.item_id AS itemId,i.name,r.quantity,r.unit_cost AS unitCost,r.received_on AS receivedOn,r.received_by AS receivedBy FROM $receipts r JOIN $items i ON i.id=r.item_id ORDER BY r.received_on DESC, r.id DESC LIMIT 100"),'issues'=>self::rows("SELECT s.id,s.item_id AS itemId,i.name,s.quantity,s.issued_on AS issuedOn,s.recipient,s.issued_by AS issuedBy FROM $issues s JOIN $items i ON i.id=s.item_id ORDER BY s.issued_on DESC, s.id DESC LIMIT 100"),'monthly'=>$monthly];}
        if(($body['action']??'')==='receive'&&$method==='POST'){$id=(int)($body['itemId']??0);$quantity=(int)($body['quantity']??0);$cost=(int)($body['unitCost']??-1);$date=self::text($body,'receivedOn');if($id<1||$quantity<1||$cost<0||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$date))return self::deny('Hãy nhập số lượng, giá nhập và ngày nhập.');if(!self::row("SELECT id FROM $items WHERE id=%d",[$id]))return self::deny('Không tìm thấy mặt hàng.',404);self::query("INSERT INTO $receipts (item_id,quantity,unit_cost,received_on,received_by) VALUES (%d,%d,%d,%s,%s)",[$id,$quantity,$cost,$date,$access['user']->user_email]);self::query("UPDATE $items SET stock=stock+%d WHERE id=%d",[$quantity,$id]);return ['ok'=>true];}
        if(($body['action']??'')==='issue'&&$method==='POST'){$id=(int)($body['itemId']??0);$quantity=(int)($body['quantity']??0);$date=self::text($body,'issuedOn');$item=self::row("SELECT stock,status FROM $items WHERE id=%d",[$id]);if(!$item||$item['status']!=='active'||$quantity<1||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$date))return self::deny('Hãy nhập số lượng và ngày xuất.');if((int)$item['stock']<$quantity)return self::deny('Tồn kho không đủ để xuất.',409);self::query("UPDATE $items SET stock=stock-%d WHERE id=%d AND stock>=%d",[$quantity,$id,$quantity]);self::query("INSERT INTO $issues (item_id,quantity,issued_on,recipient,issued_by) VALUES (%d,%d,%s,%s,%s)",[$id,$quantity,$date,self::text($body,'recipient'),$access['user']->user_email]);return ['ok'=>true];}
        $name=self::text($body,'name');$code=self::text($body,'code');$unit=self::text($body,'unit')?:'cái';if(!$name)return self::deny('Hãy nhập tên văn phòng phẩm.');if($method==='POST'){self::query("INSERT INTO $items (code,name,unit) VALUES (%s,%s,%s)",[$code,$name,$unit]);return ['ok'=>true];}self::query("UPDATE $items SET code=%s,name=%s,unit=%s,status=%s WHERE id=%d",[$code,$name,$unit,($body['status']??'')==='inactive'?'inactive':'active',(int)($body['id']??0)]);return ['ok'=>true];
    }

    private static function books(array $access,string $method,array $body,WP_REST_Request $request): array|WP_Error {
        $books=self::table_sql('center_books');$sales=self::table_sql('book_sales');$students=self::table_sql('students');$receipts=self::table_sql('book_receipts');
        if(!self::row("SHOW COLUMNS FROM $books LIKE %s",['publisher']))self::query("ALTER TABLE $books ADD publisher varchar(255) NOT NULL DEFAULT ''");
        if(!self::row("SHOW COLUMNS FROM $receipts LIKE %s",['unit_cost']))self::query("ALTER TABLE $receipts ADD unit_cost bigint(20) NOT NULL DEFAULT 0");
        if($method==='GET'){$month=(string)$request->get_param('month');$monthly=[];if(preg_match('/^\d{4}-\d{2}$/',$month)){$start=$month.'-01';$end=gmdate('Y-m-d',strtotime($start.' +1 month'));$monthly=self::rows("SELECT b.id,b.title,b.code,(COALESCE(rb.qty,0)-COALESCE(sb.qty,0)) AS opening,COALESCE(ri.qty,0) AS inbound,COALESCE(so.qty,0) AS outbound FROM $books b LEFT JOIN (SELECT book_id,SUM(quantity) qty FROM $receipts WHERE received_on < %s GROUP BY book_id) rb ON rb.book_id=b.id LEFT JOIN (SELECT book_id,SUM(quantity) qty FROM $sales WHERE sold_at < %s GROUP BY book_id) sb ON sb.book_id=b.id LEFT JOIN (SELECT book_id,SUM(quantity) qty FROM $receipts WHERE received_on >= %s AND received_on < %s GROUP BY book_id) ri ON ri.book_id=b.id LEFT JOIN (SELECT book_id,SUM(quantity) qty FROM $sales WHERE sold_at >= %s AND sold_at < %s GROUP BY book_id) so ON so.book_id=b.id HAVING opening<>0 OR inbound<>0 OR outbound<>0 ORDER BY b.title",[$start,$start,$start,$end,$start,$end]);}return ['books'=>self::rows("SELECT id,title,code,publisher,stock,cost_price AS costPrice,sale_price AS salePrice,status FROM $books ORDER BY title"),'sales'=>self::rows("SELECT s.id,s.book_id AS bookId,b.title,s.student_id AS studentId,st.full_name AS studentName,s.quantity,s.unit_price AS unitPrice,s.sold_by AS soldBy,s.sold_at AS soldAt FROM $sales s JOIN $books b ON b.id=s.book_id LEFT JOIN $students st ON st.id=s.student_id ORDER BY s.id DESC LIMIT 250"),'receipts'=>self::rows("SELECT r.id,r.book_id AS bookId,b.title,r.quantity,r.unit_cost AS unitCost,r.received_on AS receivedOn,r.received_by AS receivedBy FROM $receipts r JOIN $books b ON b.id=r.book_id ORDER BY r.received_on DESC, r.id DESC LIMIT 100"),'monthly'=>$monthly];}
        if(($body['action']??'')==='receive'&&$method==='POST'){$id=(int)($body['bookId']??0);$quantity=(int)($body['quantity']??0);$cost=(int)($body['unitCost']??-1);$date=self::text($body,'receivedOn');if($id<1||$quantity<1||$cost<0||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$date))return self::deny('Hãy nhập số lượng, giá nhập và ngày nhập.');if(!self::row("SELECT id FROM $books WHERE id=%d",[$id]))return self::deny('Không tìm thấy sách.',404);self::query("INSERT INTO $receipts (book_id,quantity,unit_cost,received_on,received_by) VALUES (%d,%d,%d,%s,%s)",[$id,$quantity,$cost,$date,$access['user']->user_email]);self::query("UPDATE $books SET stock=stock+%d WHERE id=%d",[$quantity,$id]);return ['ok'=>true];}
        if(($body['action']??'')==='sell'&&$method==='POST'){$id=(int)($body['bookId']??0);$quantity=(int)($body['quantity']??0);$price=(int)($body['unitPrice']??-1);$book=self::row("SELECT stock FROM $books WHERE id=%d AND status='active'",[$id]);if(!$book||$quantity<1||$price<0)return self::deny('Sách, số lượng hoặc giá bán không hợp lệ.');if((int)$book['stock']<$quantity)return self::deny('Tồn kho không đủ để bán.',409);global $wpdb;$wpdb->query('START TRANSACTION');self::query("UPDATE $books SET stock=stock-%d WHERE id=%d AND stock >= %d",[$quantity,$id,$quantity]);self::query("INSERT INTO $sales (book_id,student_id,quantity,unit_price,sold_by) VALUES (%d,%s,%d,%d,%s)",[$id,empty($body['studentId'])?null:(int)$body['studentId'],$quantity,$price,$access['user']->user_email]);$wpdb->query('COMMIT');return ['ok'=>true];}
        $title=self::text($body,'title');$code=self::text($body,'code');$publisher=self::text($body,'publisher');if(!$title||!$code||!$publisher)return self::deny('Hãy nhập mã sách, tên sách và nhà xuất bản.');if($method==='POST'){self::query("INSERT INTO $books (title,code,publisher,stock,cost_price,sale_price) VALUES (%s,%s,%s,%d,%d,%d)",[$title,$code,$publisher,0,0,0]);return ['ok'=>true];}self::query("UPDATE $books SET title=%s,code=%s,publisher=%s,status=%s WHERE id=%d",[$title,$code,$publisher,($body['status']??'')==='inactive'?'inactive':'active',(int)($body['id']??0)]);return ['ok'=>true];
    }

    private static function admissions_report(array $access,WP_REST_Request $request): array|WP_Error {
        if(!self::can($access,'reception.view'))return self::deny('Bạn không có quyền xem báo cáo tiếp nhận.',403);
        $today=current_time('Y-m-d');
        $from=sanitize_text_field((string)($request->get_param('from')?:substr($today,0,8).'01'));
        $to=sanitize_text_field((string)($request->get_param('to')?:$today));
        if(!preg_match('/^\d{4}-\d{2}-\d{2}$/',$from)||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$to))return self::deny('Khoảng ngày không hợp lệ.');
        if($from>$to)return self::deny('Từ ngày không được sau đến ngày.');
        $ad=self::table_sql('student_admissions');$s=self::table_sql('students');$co=self::table_sql('courses');$ref=self::table_sql('employees');$tuition=self::table_sql('tuition_records');$payments=self::table_sql('tuition_payments');
        if(!self::row("SHOW TABLES LIKE %s",[str_replace('`','',self::table('tuition_payments'))]))self::query("CREATE TABLE ".self::table_sql('tuition_payments')." (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, tuition_record_id bigint(20) unsigned NOT NULL, amount bigint(20) NOT NULL, payment_method varchar(32) NOT NULL DEFAULT 'cash', paid_by varchar(320) NOT NULL, paid_by_name varchar(255) NOT NULL DEFAULT '', note varchar(1000) NOT NULL DEFAULT '', paid_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (id), KEY tuition_record_id (tuition_record_id))");
        $courseMatch="(tr.course_id=a.course_id OR LOWER(TRIM((SELECT c_tr.name FROM $co c_tr WHERE c_tr.id=tr.course_id)))=LOWER(TRIM(co.name)) OR (CHAR_LENGTH(LOWER(TRIM(co.name)))>=12 AND CHAR_LENGTH(LOWER(TRIM((SELECT c_tr.name FROM $co c_tr WHERE c_tr.id=tr.course_id))))>=12 AND LEFT(LOWER(TRIM(co.name)),18)=LEFT(LOWER(TRIM((SELECT c_tr.name FROM $co c_tr WHERE c_tr.id=tr.course_id))),18)))";
        $laterCourse="(a_later.course_id=a.course_id OR LOWER(TRIM(co_later.name))=LOWER(TRIM(co.name)) OR (CHAR_LENGTH(LOWER(TRIM(co.name)))>=12 AND CHAR_LENGTH(LOWER(TRIM(co_later.name)))>=12 AND LEFT(LOWER(TRIM(co.name)),18)=LEFT(LOWER(TRIM(co_later.name)),18)))";
        $laterBlock="NOT EXISTS (SELECT 1 FROM $ad a_later JOIN $co co_later ON co_later.id=a_later.course_id WHERE a_later.student_id=a.student_id AND a_later.id>a.id AND $laterCourse AND a_later.created_at<=tr.created_at)";
        $attributed="(tr.created_at>=a.created_at OR (a.tuition_record_id IS NOT NULL AND tr.id<=a.tuition_record_id) OR EXISTS (SELECT 1 FROM $payments tp_att WHERE tp_att.tuition_record_id=tr.id AND tp_att.paid_at>=a.created_at) OR (tr.status='paid' AND tr.paid_at IS NOT NULL AND tr.paid_at>=a.created_at AND NOT EXISTS (SELECT 1 FROM $payments tp0 WHERE tp0.tuition_record_id=tr.id)))";
        $scopeTr="tr.student_id=a.student_id AND $courseMatch AND $laterBlock AND $attributed";
        $paidExpr="IF(tr.created_at>=a.created_at OR (a.tuition_record_id IS NOT NULL AND tr.id<=a.tuition_record_id),IF(COALESCE(pay_agg.pay_cnt,0)>0,pay_agg.pay_sum,IF(tr.status='paid',tr.final_amount,0)),COALESCE((SELECT SUM(tp_ep.amount) FROM $payments tp_ep WHERE tp_ep.tuition_record_id=tr.id AND tp_ep.paid_at>=a.created_at),0)+IF(tr.status='paid' AND tr.paid_at IS NOT NULL AND tr.paid_at>=a.created_at AND NOT EXISTS (SELECT 1 FROM $payments tp_leg WHERE tp_leg.tuition_record_id=tr.id),tr.final_amount,0))";
        $raw=self::rows("SELECT a.id,DATE(a.created_at) AS receivedDate,s.code AS studentCode,s.full_name AS studentName,COALESCE(s.phone,'') AS studentPhone,co.name AS courseName,COALESCE(ref.full_name,'Chưa ghi người tiếp nhận') AS referrerName,a.status,COALESCE((SELECT SUM($paidExpr) FROM $tuition tr LEFT JOIN (SELECT tuition_record_id,COUNT(*) AS pay_cnt,SUM(amount) AS pay_sum FROM $payments GROUP BY tuition_record_id) pay_agg ON pay_agg.tuition_record_id=tr.id WHERE $scopeTr),0) AS paidAmount FROM $ad a JOIN $s s ON s.id=a.student_id JOIN $co co ON co.id=a.course_id LEFT JOIN $ref ref ON ref.id=a.referrer_employee_id WHERE DATE(a.created_at) BETWEEN %s AND %s ORDER BY a.created_at DESC,a.id DESC",[$from,$to]);
        $admissions=[];$summary=['count'=>0,'paidAmount'=>0];
        foreach($raw as $item){
            $paid=(int)($item['paidAmount']??0);
            $admissions[]=['id'=>(int)$item['id'],'receivedDate'=>(string)$item['receivedDate'],'studentCode'=>(string)$item['studentCode'],'studentName'=>(string)$item['studentName'],'studentPhone'=>(string)($item['studentPhone']??''),'courseName'=>(string)$item['courseName'],'referrerName'=>(string)$item['referrerName'],'status'=>(string)$item['status'],'paidAmount'=>$paid];
            $summary['count']++;$summary['paidAmount']+=$paid;
        }
        return ['from'=>$from,'to'=>$to,'admissions'=>$admissions,'summary'=>$summary];
    }

    private static function revenue_report(array $access,WP_REST_Request $request): array|WP_Error {
        if(!self::can($access,'revenue.view'))return self::deny('Bạn không có quyền xem báo cáo doanh thu.',403);
        $month=(string)($request->get_param('month')?:current_time('Y-m'));if(!preg_match('/^\d{4}-\d{2}$/',$month))return self::deny('Tháng báo cáo không hợp lệ.');
        $tuition=self::table_sql('tuition_records');$admissions=self::table_sql('student_admissions');$classes=self::table_sql('center_classes');$sales=self::table_sql('book_sales');$books=self::table_sql('center_books');$employees=self::table_sql('employees');
        if(!self::row("SHOW COLUMNS FROM $admissions LIKE %s",['referrer_employee_id']))self::query("ALTER TABLE $admissions ADD referrer_employee_id bigint(20) unsigned NULL");
        $rows=self::rows("SELECT COALESCE(t.class_id,a.class_id) AS classId,c.name AS className,t.paid_by_name AS employeeName,DATE_FORMAT(t.paid_at,'%Y-%m-%d') AS paidDate,COUNT(*) AS receipts,SUM(t.final_amount) AS revenue FROM $tuition t LEFT JOIN $admissions a ON a.tuition_record_id=t.id LEFT JOIN $classes c ON c.id=COALESCE(t.class_id,a.class_id) WHERE t.status='paid' AND DATE_FORMAT(t.paid_at,'%Y-%m')=%s GROUP BY COALESCE(t.class_id,a.class_id),c.name,t.paid_by_name,DATE(t.paid_at) ORDER BY paidDate DESC,c.name",[$month]);
        $byReferrer=self::rows("SELECT COALESCE(a.referrer_employee_id,0) AS referrerEmployeeId,COALESCE(MAX(ref.full_name),'Chưa ghi người tiếp nhận') AS referrerName,COUNT(*) AS receipts,COUNT(DISTINCT t.student_id) AS students,SUM(t.final_amount) AS revenue FROM $tuition t LEFT JOIN $admissions a ON a.tuition_record_id=t.id LEFT JOIN $employees ref ON ref.id=a.referrer_employee_id WHERE t.status='paid' AND DATE_FORMAT(t.paid_at,'%Y-%m')=%s GROUP BY COALESCE(a.referrer_employee_id,0) ORDER BY SUM(t.final_amount) DESC",[$month]);
        $book=self::row("SELECT COALESCE(SUM(s.quantity*s.unit_price),0) AS revenue,COALESCE(SUM(s.quantity*(s.unit_price-b.cost_price)),0) AS grossProfit FROM $sales s JOIN $books b ON b.id=s.book_id WHERE DATE_FORMAT(s.sold_at,'%Y-%m')=%s",[$month])?:[];
        return ['month'=>$month,'tuition'=>$rows,'byReferrer'=>$byReferrer,'bookRevenue'=>(int)($book['revenue']??0),'bookGrossProfit'=>(int)($book['grossProfit']??0)];
    }

    private static function dashboard(array $access): array|WP_Error {
        
        $students=self::table_sql('students');$employees=self::table_sql('employees');$classes=self::table_sql('center_classes');$attendance=self::table_sql('staff_attendance');$enroll=self::table_sql('student_enrollments');
        global $wpdb; $today=current_time('Y-m-d');
        $summary=[
            'students'=>(int)$wpdb->get_var("SELECT COUNT(*) FROM $students WHERE status='active'"),
            'employees'=>(int)$wpdb->get_var("SELECT COUNT(*) FROM $employees WHERE status='active'"),
            'classes'=>(int)$wpdb->get_var("SELECT COUNT(*) FROM $classes WHERE status='active'"),
        ];
        $daily=self::row("SELECT COALESCE(SUM(status='present'),0) AS present,COALESCE(SUM(status='absent'),0) AS absent,COALESCE(SUM(late_minutes),0) AS late_minutes FROM $attendance WHERE work_date=%s",[$today]) ?: [];
        $summary['present']=(int)($daily['present']??0);$summary['absent']=(int)($daily['absent']??0);$summary['lateMinutes']=(int)($daily['late_minutes']??0);
        $recent=self::rows("SELECT s.id,s.code,s.full_name AS fullName,s.phone,s.status,GROUP_CONCAT(c.name SEPARATOR ', ') AS classNames FROM $students s LEFT JOIN $enroll se ON se.student_id=s.id AND se.status='active' LEFT JOIN $classes c ON c.id=se.class_id GROUP BY s.id ORDER BY s.id DESC LIMIT 6");
        $active=self::rows("SELECT c.id,c.code,c.name,c.course_name AS courseName,c.schedule,c.start_time AS startTime,c.end_time AS endTime,c.room,e.full_name AS teacherName,(SELECT COUNT(*) FROM $enroll se WHERE se.class_id=c.id AND se.status='active') AS studentCount FROM $classes c LEFT JOIN $employees e ON e.id=c.teacher_id WHERE c.status='active' ORDER BY c.id DESC LIMIT 5");
        return ['summary'=>$summary,'recentStudents'=>$recent,'activeClasses'=>$active,'today'=>$today];
    }

    private static function students(array $a,string $method,array $body): mixed {
        global $wpdb;$s=self::table_sql('students');$en=self::table_sql('student_enrollments');$c=self::table_sql('center_classes');
        if($method==='GET'){
            
            $select="SELECT s.id,s.code,s.full_name AS fullName,s.phone,s.guardian_name AS guardianName,s.guardian_phone AS guardianPhone,s.status,s.note,GROUP_CONCAT(c.name SEPARATOR ', ') AS classNames,MAX(c.id) AS classId FROM $s s";
            if($a['role']==='teacher')$result=self::rows($select." JOIN $en se ON se.student_id=s.id AND se.status='active' JOIN $c c ON c.id=se.class_id WHERE c.teacher_id=%d GROUP BY s.id ORDER BY s.full_name",[$a['employeeId']]);
            else $result=self::rows($select." LEFT JOIN $en se ON se.student_id=s.id AND se.status='active' LEFT JOIN $c c ON c.id=se.class_id GROUP BY s.id ORDER BY CASE s.status WHEN 'active' THEN 0 ELSE 1 END,s.full_name");
            $enrollmentRows=self::rows("SELECT se.student_id AS studentId,se.class_id AS classId,c.name AS className,c.code AS classCode,COALESCE(se.start_session_number,1) AS startSessionNumber FROM $en se JOIN $c c ON c.id=se.class_id WHERE se.status='active' ORDER BY c.name");
            $byStudent=[];
            foreach($enrollmentRows as $row){$studentId=(int)$row['studentId'];$byStudent[$studentId][]=['classId'=>(int)$row['classId'],'className'=>(string)$row['className'],'classCode'=>(string)$row['classCode'],'startSessionNumber'=>(int)$row['startSessionNumber']];}
            foreach($result as &$student)$student['activeEnrollments']=$byStudent[(int)$student['id']]??[];
            unset($student);
            return ['students'=>$result];
        }
        if(!self::can($a,'students.manage'))return self::deny('Bạn không có quyền sửa hồ sơ học viên.',403);
        if($method==='POST'){
            $name=self::text($body,'fullName');if($name==='')return self::deny('Vui lòng nhập họ tên học viên.');
            $code=self::next_code('student_code_sequence','students','HV');
            $ok=$wpdb->insert(self::table('students'),['code'=>$code,'full_name'=>$name,'phone'=>self::text($body,'phone'),'guardian_name'=>self::text($body,'guardianName'),'guardian_phone'=>self::text($body,'guardianPhone'),'status'=>'active','note'=>self::text($body,'note')]);
            if($ok===false)return self::fail_if_db_error() ?: self::deny('Không thể thêm học viên.',500);
            $id=(int)$wpdb->insert_id;$class=(int)($body['classId']??0);if($class)$wpdb->insert(self::table('student_enrollments'),['student_id'=>$id,'class_id'=>$class,'status'=>'active']);
            return new WP_REST_Response(['id'=>$id,'code'=>$code,'fullName'=>$name],201);
        }
        if($method==='PATCH'){
            $id=(int)($body['id']??0);if(!$id)return self::deny('Thiếu mã học viên.');
            if(($body['action']??'')==='complete_enrollment'){$classId=(int)($body['classId']??0);if(!$classId)return self::deny('Vui lòng chọn lớp cần kết thúc.');$updated=$wpdb->update(self::table('student_enrollments'),['status'=>'completed'],['student_id'=>$id,'class_id'=>$classId,'status'=>'active']);if(!$updated)return self::deny('Học viên không còn đang học lớp này.',404);return ['ok'=>true];}
            if(($body['action']??'')==='add_enrollment'){$classId=(int)($body['classId']??0);if(!$classId)return self::deny('Vui lòng chọn lớp học.');$start=max(1,(int)($body['startSessionNumber']??1));$wpdb->query($wpdb->prepare('INSERT INTO '.self::table_sql('student_enrollments').' (student_id,class_id,status,start_session_number) VALUES (%d,%d,\'active\',%d) ON DUPLICATE KEY UPDATE status=VALUES(status),start_session_number=VALUES(start_session_number)',$id,$classId,$start));return ['ok'=>true];}
            $name=self::text($body,'fullName');if($name==='')return self::deny('Thiếu mã hoặc họ tên học viên.');
            $wpdb->update(self::table('students'),['full_name'=>$name,'phone'=>self::text($body,'phone'),'guardian_name'=>self::text($body,'guardianName'),'guardian_phone'=>self::text($body,'guardianPhone'),'status'=>($body['status']??'')==='inactive'?'inactive':'active','note'=>self::text($body,'note')],['id'=>$id]);
            if(array_key_exists('classId',$body)){$addOnly=($body['enrollmentAction']??'')==='add';if(!$addOnly)$wpdb->update(self::table('student_enrollments'),['status'=>'completed'],['student_id'=>$id,'status'=>'active']);$class=(int)$body['classId'];if($class){$start=max(1,(int)($body['startSessionNumber']??1));$wpdb->query($wpdb->prepare('INSERT INTO '.self::table_sql('student_enrollments').' (student_id,class_id,status,start_session_number) VALUES (%d,%d,\'active\',%d) ON DUPLICATE KEY UPDATE status=VALUES(status),start_session_number=VALUES(start_session_number)',$id,$class,$start));}}
            return ['ok'=>true];
        }
        return self::deny('Phương thức không được hỗ trợ.',405);
    }

    private static function employees(array $a,string $method,array $body): mixed {
        global $wpdb;$e=self::table_sql('employees');
        if($method!=='GET'&&!self::can($a,'employees.manage'))return self::deny('Bạn không có quyền quản lý nhân sự.',403);
        if($method==='GET')return ['employees'=>self::rows(self::can($a,'employees.manage')?"SELECT id,code,full_name AS fullName,phone,position,specialty,status FROM $e ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END,full_name":"SELECT id,full_name AS fullName,position,status FROM $e WHERE status='active' ORDER BY full_name")];
        if($method==='POST'){$name=self::text($body,'fullName');if($name==='')return self::deny('Vui lòng nhập họ tên nhân sự.');$code=self::next_code('employee_code_sequence','employees','NV');$ok=$wpdb->insert(self::table('employees'),['code'=>$code,'full_name'=>$name,'phone'=>self::text($body,'phone'),'position'=>self::text($body,'position'),'specialty'=>self::text($body,'specialty'),'status'=>'active']);if($ok===false)return self::fail_if_db_error()?:self::deny('Không thể thêm nhân sự.',500);return new WP_REST_Response(['id'=>(int)$wpdb->insert_id,'code'=>$code,'fullName'=>$name],201);}
        if($method==='PATCH'){$id=(int)($body['id']??0);$name=self::text($body,'fullName');if(!$id||$name==='')return self::deny('Thiếu mã hoặc họ tên nhân sự.');$wpdb->update(self::table('employees'),['full_name'=>$name,'phone'=>self::text($body,'phone'),'position'=>self::text($body,'position'),'specialty'=>self::text($body,'specialty'),'status'=>($body['status']??'')==='inactive'?'inactive':'active'],['id'=>$id]);return ['ok'=>true];}
        return self::deny('Phương thức không được hỗ trợ.',405);
    }

    private static function courses(array $a,string $method,array $body): mixed {
        global $wpdb;$t=self::table_sql('courses');
        if($method==='GET'){HP_Entrance_Test_Api::ensure_schema();return ['courses'=>self::rows("SELECT id,name,category,duration_months AS durationMonths,billing_unit AS billingUnit,lesson_count AS lessonCount,tuition,status,entrance_exam_id AS entranceExamId FROM $t ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END,name")];}
        HP_Entrance_Test_Api::ensure_schema();
        if(!self::can($a,'courses.manage'))return self::deny('Bạn không có quyền sửa khóa học.',403);
        $name=self::text($body,'name');$duration=(int)($body['durationMonths']??0);$billing=($body['billingUnit']??'')==='session'?'session':'month';$lessonCount=max(0,(int)($body['lessonCount']??0));$tuition=(int)($body['tuition']??-1);if($name===''||$duration<1||$tuition<0)return self::deny('Vui lòng nhập tên khóa học, học phí hợp lệ và thời lượng từ 1 tháng.');
        $entranceExamId=(int)($body['entranceExamId']??0);
        if($method==='POST'){$ok=$wpdb->insert(self::table('courses'),['name'=>$name,'category'=>self::text($body,'category','Tin học'),'duration_months'=>$duration,'billing_unit'=>$billing,'lesson_count'=>$lessonCount,'tuition'=>$tuition,'status'=>'active','entrance_exam_id'=>$entranceExamId>0?$entranceExamId:null]);if($ok===false)return self::fail_if_db_error()?:self::deny('Không thể thêm khóa học.',500);return new WP_REST_Response(['id'=>(int)$wpdb->insert_id],201);}
        if($method==='PATCH'){$id=(int)($body['id']??0);if(!$id)return self::deny('Thiếu thông tin khóa học.');$wpdb->update(self::table('courses'),['name'=>$name,'category'=>self::text($body,'category','Tin học'),'duration_months'=>$duration,'billing_unit'=>$billing,'lesson_count'=>$lessonCount,'tuition'=>$tuition,'status'=>($body['status']??'')==='inactive'?'inactive':'active','entrance_exam_id'=>$entranceExamId>0?$entranceExamId:null],['id'=>$id]);return ['ok'=>true];}
        return self::deny('Phương thức không được hỗ trợ.',405);
    }

    private static function generated_class_dates(string $start,array $weekdays,int $count): array {
        $date=DateTimeImmutable::createFromFormat('!Y-m-d',$start,new DateTimeZone('UTC'));if(!$date)return [];$dates=[];
        for($scanned=0;count($dates)<$count&&$scanned<$count*7+14;$scanned++){$weekday=(int)$date->format('N');if(in_array($weekday,$weekdays,true))$dates[]=$date->format('Y-m-d');$date=$date->modify('+1 day');}
        return $dates;
    }

    private static function classes(array $a,string $method,array $body): mixed {
        global $wpdb;$c=self::table_sql('center_classes');$e=self::table_sql('employees');$en=self::table_sql('student_enrollments');
        if($method==='GET'){
            $sessions=self::table_sql('class_program_sessions');
            $sql="SELECT c.id,c.code,c.name,c.course_name AS courseName,c.teacher_id AS teacherId,e.full_name AS teacherName,c.care_employee_id AS careEmployeeId,care.full_name AS careEmployeeName,c.room,c.schedule,(SELECT MIN(s.lesson_date) FROM $sessions s WHERE s.class_id=c.id) AS startDate,c.start_time AS startTime,c.end_time AS endTime,c.capacity,c.status,(SELECT COUNT(*) FROM $en se WHERE se.class_id=c.id AND se.status='active') AS studentCount FROM $c c LEFT JOIN $e e ON e.id=c.teacher_id LEFT JOIN $e care ON care.id=c.care_employee_id";
            $rows=$a['role']==='teacher'?self::rows($sql.' WHERE c.teacher_id=%d ORDER BY c.name',[$a['employeeId']]):self::rows($sql." ORDER BY CASE c.status WHEN 'active' THEN 0 ELSE 1 END,c.name");
            return ['classes'=>$rows];
        }
        if(!self::can($a,'classes.manage'))return self::deny('Bạn không có quyền sửa lớp học.',403);
        $name=self::text($body,'name');$course=self::text($body,'courseName');if($name===''||$course==='')return self::deny('Vui lòng nhập tên lớp và khóa học.');
        $weekdayLabels=[1=>'Thứ 2',2=>'Thứ 3',3=>'Thứ 4',4=>'Thứ 5',5=>'Thứ 6',6=>'Thứ 7',7=>'Chủ nhật'];$scheduling=$method==='POST'||isset($body['scheduleDays']);$weekdays=[];
        if(isset($body['scheduleDays'])&&is_array($body['scheduleDays']))foreach($body['scheduleDays'] as $day){$day=(int)$day;if($day>=1&&$day<=7)$weekdays[]=$day;}
        elseif(isset($body['schedule']))foreach($weekdayLabels as $day=>$label)if(str_contains((string)$body['schedule'],$label))$weekdays[]=$day;
        $weekdays=array_values(array_unique($weekdays));sort($weekdays);$startDate=self::text($body,'startDate');$startTime=self::text($body,'startTime');$endTime=self::text($body,'endTime');
        if($scheduling&&(!preg_match('/^\d{4}-\d{2}-\d{2}$/',$startDate)||!checkdate((int)substr($startDate,5,2),(int)substr($startDate,8,2),(int)substr($startDate,0,4))||!$weekdays||!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/',$startTime)||!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/',$endTime)||$startTime>=$endTime))return self::deny('Hãy chọn ngày bắt đầu, ít nhất một thứ học và khung giờ hợp lệ.');
        $schedule=$weekdays?implode(', ',array_map(fn($day)=>$weekdayLabels[$day],$weekdays)):self::text($body,'schedule');
        $data=['name'=>$name,'course_name'=>$course,'teacher_id'=>(int)($body['teacherId']??0)?:null,'care_employee_id'=>(int)($body['careEmployeeId']??0)?:null,'room'=>self::text($body,'room'),'schedule'=>$schedule,'start_time'=>$startTime,'end_time'=>$endTime,'capacity'=>max(1,(int)($body['capacity']??15))];
        $dates=[];if($scheduling){$courses=self::table_sql('courses');$courseRow=self::row("SELECT lesson_count AS lessonCount,duration_months AS durationMonths FROM $courses WHERE LOWER(TRIM(name))=LOWER(TRIM(%s)) LIMIT 1",[$course]);$count=(int)($body['sessionCount']??0);if(!$count)$count=(int)($courseRow['lessonCount']??0);if(!$count)$count=(int)($courseRow['durationMonths']??0)*4*count($weekdays);if($count<1||$count>500)return self::deny('Số buổi học phải từ 1 đến 500. Hãy cấu hình số buổi cho khóa học hoặc nhập số buổi cần xếp.');$dates=self::generated_class_dates($startDate,$weekdays,$count);if(count($dates)!==$count)return self::deny('Không thể tạo đủ lịch học từ ngày bắt đầu đã chọn.');}
        if($method==='POST'){$data['code']=self::text($body,'code','LH-'.substr((string)time(),-6));$data['status']='active';$wpdb->query('START TRANSACTION');$ok=$wpdb->insert(self::table('center_classes'),$data);if($ok===false){$wpdb->query('ROLLBACK');return self::fail_if_db_error()?:self::deny('Không thể tạo lớp học.',500);}$classId=(int)$wpdb->insert_id;$sessions=self::table('class_program_sessions');foreach($dates as $index=>$lessonDate){$number=$index+1;if($wpdb->insert($sessions,['class_id'=>$classId,'session_number'=>$number,'title'=>'Buổi '.$number,'content'=>'','lesson_date'=>$lessonDate])===false){$wpdb->query('ROLLBACK');return self::fail_if_db_error()?:self::deny('Không thể tạo lịch học cho lớp.',500);}}$wpdb->query('COMMIT');return new WP_REST_Response(['id'=>$classId,'code'=>$data['code'],'name'=>$name,'sessions'=>count($dates)],201);}
        if($method==='PATCH'){$id=(int)($body['id']??0);if(!$id)return self::deny('Thiếu thông tin lớp học.');$data['status']=($body['status']??'')==='inactive'?'inactive':'active';$wpdb->update(self::table('center_classes'),$data,['id'=>$id]);if($scheduling&&$dates){$sessions=self::table('class_program_sessions');if(!(int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM $sessions WHERE class_id=%d",$id)))foreach($dates as $index=>$lessonDate){$number=$index+1;$wpdb->insert($sessions,['class_id'=>$id,'session_number'=>$number,'title'=>'Buổi '.$number,'content'=>'','lesson_date'=>$lessonDate]);}}return ['ok'=>true];}
        return self::deny('Phương thức không được hỗ trợ.',405);
    }

    private static function attendance(array $a,string $method,array $body,WP_REST_Request $request): mixed {
        global $wpdb;$e=self::table_sql('employees');$att=self::table_sql('staff_attendance');
        if($method==='GET'){
            
            $date=(string)($request->get_param('date')?:current_time('Y-m-d'));$shift=self::text(['shift'=>$request->get_param('shift')?:'Ca chính'],'shift');if(!preg_match('/^\d{4}-\d{2}-\d{2}$/',$date))return self::deny('Ngày chấm công không hợp lệ.');
            $scheduled=$shift==='Theo lịch phân công';$fields=$scheduled?",(SELECT MIN(w.start_time) FROM ".self::table_sql('work_assignments')." w WHERE w.employee_id=e.id AND w.work_date=%s) AS scheduledStart,(SELECT MAX(w.end_time) FROM ".self::table_sql('work_assignments')." w WHERE w.employee_id=e.id AND w.work_date=%s) AS scheduledEnd,(SELECT GROUP_CONCAT(DISTINCT w.assignment_type ORDER BY w.assignment_type SEPARATOR ',') FROM ".self::table_sql('work_assignments')." w WHERE w.employee_id=e.id AND w.work_date=%s) AS scheduledTypes":"";
            $sql="SELECT e.id AS employeeId,e.code,e.full_name AS fullName,e.position,a.status,a.late_minutes AS lateMinutes,a.note,a.recorded_by_name AS recordedByName$fields FROM $e e LEFT JOIN $att a ON a.employee_id=e.id AND a.work_date=%s AND a.shift_name=%s WHERE e.status='active'";$params=$scheduled?[$date,$date,$date,$date,$shift]:[$date,$shift];$exists=$scheduled?' AND EXISTS (SELECT 1 FROM '.self::table_sql('work_assignments').' wa WHERE wa.employee_id=e.id AND wa.work_date=%s)':'';
            $entries=$a['role']==='teacher'?self::rows($sql.$exists.' AND e.id=%d ORDER BY e.full_name',array_merge($params,$scheduled?[$date]:[],[$a['employeeId']])):self::rows($sql.$exists.' ORDER BY e.full_name',array_merge($params,$scheduled?[$date]:[]));
            return ['entries'=>$entries,'date'=>$date,'shift'=>$shift];
        }
        if(!self::can($a,'attendance.manage'))return self::deny('Bạn không có quyền ghi chấm công.',403);
        $date=(string)($body['date']??'');$shift=self::text($body,'shift','Ca chính')?:'Ca chính';$entries=$body['entries']??null;if(!preg_match('/^\d{4}-\d{2}-\d{2}$/',$date)||!is_array($entries))return self::deny('Ngày hoặc danh sách chấm công không hợp lệ.');if($date!==current_time('Y-m-d'))return self::deny('Chấm công chỉ được chỉnh sửa trong ngày hiện tại. Ngày khác chỉ được xem.',409);
        if($shift==='Theo lịch phân công')foreach($entries as $entry){$employee=(int)($entry['employeeId']??0);if($employee&&!self::row('SELECT id FROM '.self::table_sql('work_assignments').' WHERE employee_id=%d AND work_date=%s LIMIT 1',[$employee,$date]))return self::deny('Chỉ chấm công cho nhân viên có lịch phân công trong ngày này.',409);}
        $wpdb->query('START TRANSACTION');
        foreach($entries as $entry){$employee=(int)($entry['employeeId']??0);$status=$entry['status']??'';if(!$employee||!in_array($status,['present','absent'],true))continue;$late=$status==='present'?min(1440,max(0,(int)($entry['lateMinutes']??0))):0;$data=['employee_id'=>$employee,'work_date'=>$date,'shift_name'=>$shift,'status'=>$status,'late_minutes'=>$late,'note'=>substr(sanitize_textarea_field((string)($entry['note']??'')),0,500),'recorded_by'=>(string)$a['user']->ID,'recorded_by_name'=>$a['user']->display_name,'updated_at'=>current_time('mysql')];$sql='INSERT INTO '.self::table_sql('staff_attendance').' (employee_id,work_date,shift_name,status,late_minutes,note,recorded_by,recorded_by_name,updated_at) VALUES (%d,%s,%s,%s,%d,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE status=VALUES(status),late_minutes=VALUES(late_minutes),note=VALUES(note),recorded_by=VALUES(recorded_by),recorded_by_name=VALUES(recorded_by_name),updated_at=CURRENT_TIMESTAMP';$wpdb->query($wpdb->prepare($sql,array_values($data)));}
        if($wpdb->last_error!==''){$wpdb->query('ROLLBACK');return self::fail_if_db_error()?:self::deny('Không thể lưu chấm công.',500);}$wpdb->query('COMMIT');return ['ok'=>true,'saved'=>count($entries)];
    }

    private static function attendance_report(array $a,WP_REST_Request $request): mixed {
        $month=(string)($request->get_param('month')?:current_time('Y-m'));if(!preg_match('/^\d{4}-\d{2}$/',$month))return self::deny('Tháng báo cáo không hợp lệ.');
        $e=self::table_sql('employees');$att=self::table_sql('staff_attendance');$work=self::table_sql('work_assignments');
        $sql="SELECT e.id AS employeeId,e.code,e.full_name AS fullName,e.position,COUNT(DISTINCT CASE WHEN a.status='present' THEN a.work_date END) AS presentDays,COUNT(DISTINCT CASE WHEN a.status='absent' THEN a.work_date END) AS absentDays,SUM(CASE WHEN a.status='present' AND a.late_minutes>0 THEN 1 ELSE 0 END) AS lateCount,SUM(CASE WHEN a.status='present' THEN a.late_minutes ELSE 0 END) AS lateMinutes FROM $e e LEFT JOIN $att a ON a.employee_id=e.id AND DATE_FORMAT(a.work_date,'%%Y-%%m')=%s";
        $hoursSql="SELECT w.employee_id AS employeeId,w.assignment_type AS assignmentType,SUM(TIMESTAMPDIFF(MINUTE,w.start_time,w.end_time)) AS minutes FROM $work w JOIN $att a ON a.employee_id=w.employee_id AND a.work_date=w.work_date AND a.status='present' WHERE DATE_FORMAT(w.work_date,'%%Y-%%m')=%s";
        if($a['role']==='teacher'){$employees=self::rows($sql.' WHERE e.id=%d GROUP BY e.id ORDER BY e.full_name',[$month,$a['employeeId']]);$hours=self::rows($hoursSql.' AND w.employee_id=%d GROUP BY w.employee_id,w.assignment_type',[$month,$a['employeeId']]);}
        else{$employees=self::rows($sql.' GROUP BY e.id ORDER BY e.full_name',[$month]);$hours=self::rows($hoursSql.' GROUP BY w.employee_id,w.assignment_type',[$month]);}
        $by=[];foreach($hours as $row){$by[(int)$row['employeeId']][$row['assignmentType']]=(int)$row['minutes'];}
        foreach($employees as &$employee){$minutes=$by[(int)$employee['employeeId']]??[];$deduct=(int)$employee['lateMinutes'];foreach(['consulting','assistant','lead_teacher'] as $type){$used=min($deduct,(int)($minutes[$type]??0));$minutes[$type]=(int)($minutes[$type]??0)-$used;$deduct-=$used;}$employee['consultingHours']=round(($minutes['consulting']??0)/60,2);$employee['assistantHours']=round(($minutes['assistant']??0)/60,2);$employee['leadTeacherHours']=round(($minutes['lead_teacher']??0)/60,2);foreach(array_keys($minutes) as $type){if(in_array($type,['consulting','assistant','lead_teacher'],true))continue;$used=min($deduct,(int)$minutes[$type]);$minutes[$type]=(int)$minutes[$type]-$used;$deduct-=$used;}$employee['workedHours']=round(array_sum($minutes)/60,2);}
        return ['month'=>$month,'employees'=>$employees];
    }

    private static function center_role(WP_User $user): string {
        $roles=(array)$user->roles;
        if(in_array('administrator',$roles,true)||in_array('hp_center_admin',$roles,true))return 'admin';
        if(in_array('hp_manager',$roles,true))return 'manager';if(in_array('hp_cashier',$roles,true))return 'cashier';if(in_array('hp_teacher',$roles,true))return 'teacher';return '';
    }
    private static function role_slug(string $role): string { return ['admin'=>'hp_center_admin','manager'=>'hp_manager','cashier'=>'hp_cashier','teacher'=>'hp_teacher'][$role]??'hp_manager'; }
    private static function accept_role($value,string $fallback): string { $value=(string)$value;if(in_array($value,['admin','manager','cashier','teacher'],true))return $value;$saved=get_option('hpc_role_permissions',[]);return is_array($saved)&&isset($saved[$value]['name'])?$value:$fallback; }
    private static function employee_name(int $id): ?string { $row=self::row('SELECT full_name FROM '.self::table_sql('employees').' WHERE id=%d',[$id]);return $row['full_name']??null; }
    private static function users(array $a,string $method,array $body): mixed {
        if($a['role']!=='admin')return self::deny('Chỉ Admin được quản lý tài khoản.',403);
        if($method==='GET'){
            $users=get_users(['role__in'=>['administrator','hp_center_admin','hp_manager','hp_cashier','hp_teacher'],'orderby'=>'display_name','order'=>'ASC']);$out=[];
            foreach($users as $user){$role=self::center_role($user);if($role==='')continue;$employee=(int)get_user_meta($user->ID,'_hpc_employee_id',true);$out[]=['id'=>(int)$user->ID,'email'=>$user->user_email,'fullName'=>$user->display_name,'role'=>$role,'employeeId'=>$employee?:null,'employeeName'=>$employee?self::employee_name($employee):null,'status'=>get_user_meta($user->ID,'_hpc_status',true)==='inactive'?'inactive':'active','createdAt'=>$user->user_registered];}
            usort($out,fn($x,$y)=>(['admin'=>0,'manager'=>1,'cashier'=>2,'teacher'=>3][$x['role']]<=>['admin'=>0,'manager'=>1,'cashier'=>2,'teacher'=>3][$y['role']])?:strcmp($x['fullName'],$y['fullName']));return ['users'=>$out];
        }
        if($method==='POST'){
            $email=strtolower(sanitize_email((string)($body['email']??'')));$name=self::text($body,'fullName');$role=self::accept_role($body['role']??'','manager');$employee=$role==='teacher'?(int)($body['employeeId']??0):0;if(!is_email($email))return self::deny('Vui lòng nhập địa chỉ email hợp lệ.');if($role==='teacher'&&!$employee)return self::deny('Hãy liên kết tài khoản giáo viên với hồ sơ nhân sự.');if(email_exists($email))return self::deny('Email này đã có trong danh sách.',409);if($employee){if(!self::employee_name($employee))return self::deny('Không tìm thấy hồ sơ nhân sự đã chọn.');$linked=get_users(['meta_key'=>'_hpc_employee_id','meta_value'=>(string)$employee,'number'=>1,'fields'=>'ids']);if($linked)return self::deny('Hồ sơ nhân sự này đã được liên kết với tài khoản khác.',409);}
            $emailParts=explode('@',$email);$username=sanitize_user((string)($emailParts[0]??''),true);if($username==='')$username='center-user';$base=$username;$n=1;while(username_exists($username)){$username=$base.$n++;}
            $id=wp_insert_user(['user_login'=>$username,'user_email'=>$email,'user_pass'=>wp_generate_password(32,true,true),'display_name'=>$name?:$email,'role'=>self::role_slug($role)]);if(is_wp_error($id))return $id;update_user_meta($id,'_hpc_status','active');update_user_meta($id,'_hpc_employee_id',$employee?:'');self::sync_center_user((int)$id,$email,$name?:$email,$role,$employee?:null,'active');if(function_exists('wp_send_new_user_notifications'))wp_send_new_user_notifications((int)$id,'user');return new WP_REST_Response(['ok'=>true],201);
        }
        if($method==='PATCH'){
            $id=(int)($body['id']??0);$user=get_user_by('id',$id);if(!$user)return self::deny('Không tìm thấy tài khoản.',404);$currentRole=self::center_role($user);$role=self::accept_role($body['role']??'',$currentRole);$employee=$role==='teacher'?(int)($body['employeeId']??get_user_meta($id,'_hpc_employee_id',true)):0;if($role==='teacher'&&!$employee)return self::deny('Hãy liên kết tài khoản giáo viên với hồ sơ nhân sự.');if($employee){$linked=get_users(['meta_key'=>'_hpc_employee_id','meta_value'=>(string)$employee,'exclude'=>[$id],'number'=>1,'fields'=>'ids']);if($linked)return self::deny('Hồ sơ nhân sự này đã được liên kết với tài khoản khác.',409);}
            $status=in_array($body['status']??null,['active','inactive'],true)?$body['status']:(get_user_meta($id,'_hpc_status',true)==='inactive'?'inactive':'active');$name=array_key_exists('fullName',$body)?self::text($body,'fullName'):$user->display_name;$self=(int)$id===(int)$a['user']->ID;if(in_array('administrator',(array)$user->roles,true)&&$role!=='admin')return self::deny('Không thể đổi vai trò WordPress Administrator từ màn hình này. Hãy dùng phần Người dùng của WordPress.',403);if($self&&($role!=='admin'||$status!=='active'))return self::deny('Bạn không thể tự hạ quyền hoặc khóa tài khoản đang đăng nhập.');
            if($currentRole==='admin'&&($role!=='admin'||$status!=='active')){$admins=get_users(['role__in'=>['administrator','hp_center_admin'],'fields'=>'ids']);$active=0;foreach($admins as $adminId)if(get_user_meta($adminId,'_hpc_status',true)!=='inactive')$active++;if($active<=1)return self::deny('Không thể khóa hoặc hạ quyền quản trị viên cuối cùng.');}
            $targetRole=$role==='admin'&&in_array('administrator',(array)$user->roles,true)?'administrator':self::role_slug($role);$updated=wp_update_user(['ID'=>$id,'display_name'=>$name?:$user->user_email,'role'=>$targetRole]);if(is_wp_error($updated))return $updated;update_user_meta($id,'_hpc_status',$status);update_user_meta($id,'_hpc_employee_id',$employee?:'');self::sync_center_user($id,$user->user_email,$name?:$user->user_email,$role,$employee?:null,$status);return ['ok'=>true];
        }
        return self::deny('Phương thức không được hỗ trợ.',405);
    }
    private static function permissions_api(array $access,string $method,array $body): mixed {
        if($access['role']!=='admin')return self::deny('Chỉ Admin được cấu hình quyền theo vai trò.',403);
        $roles=['admin','manager','cashier','teacher'];$names=['admin'=>'Admin','manager'=>'Quản lý','cashier'=>'Thu ngân','teacher'=>'Giáo viên'];$defaults=self::permission_defaults();$saved=get_option('hpc_role_permissions',[]);if(!is_array($saved))$saved=[];
        foreach($saved as $key=>$value){if(!in_array($key,$roles,true)&&is_array($value)&&isset($value['name']))$roles[]=$key;}
        if($method==='GET'){$out=[];foreach($roles as $role){$entry=$saved[$role]??null;$permissions=$role==='admin'?$defaults['admin']:self::normalize_permissions(is_array($entry)&&isset($entry['permissions'])?$entry['permissions']:(is_array($entry)&&isset($entry[0])?$entry:($defaults[$role]??[])));$out[]=['role'=>$role,'name'=>$names[$role]??(is_array($entry)?($entry['name']??$role):$role),'permissions'=>$permissions];}return ['roles'=>$out];}
        if($method==='POST'&&($body['action']??'')==='create'){$name=self::text($body,'name');if(strlen($name)<2)return self::deny('Hãy nhập tên vai trò.');$slug=substr(trim(preg_replace('/[^a-z0-9]+/','-',strtolower(remove_accents($name))),'-'),0,24)?:('vai-tro-'.time());$n=2;$base=$slug;while(in_array($slug,$roles,true)){$slug=substr($base,0,28).'-'.$n;$n++;}$saved[$slug]=['name'=>$name,'permissions'=>[]];update_option('hpc_role_permissions',$saved,false);return ['ok'=>true,'role'=>$slug,'name'=>$name,'permissions'=>[]];}
        if($method==='POST'){$role=(string)($body['role']??'');if($role==='admin'||!in_array($role,$roles,true))return self::deny('Vai trò không hợp lệ hoặc không thể chỉnh quyền Admin.');$permissions=is_array($body['permissions']??null)?self::normalize_permissions($body['permissions']):[];if(isset($names[$role]))$saved[$role]=$permissions;else $saved[$role]=['name'=>is_array($saved[$role]??null)?($saved[$role]['name']??$role):$role,'permissions'=>$permissions];update_option('hpc_role_permissions',$saved,false);return ['ok'=>true,'role'=>$role,'permissions'=>$permissions];}
        return self::deny('Phương thức không được hỗ trợ.',405);
    }
    private static function sync_center_user(int $id,string $email,string $name,string $role,?int $employee,string $status): void {
        global $wpdb;$table=self::table('center_users');$exists=$wpdb->get_var($wpdb->prepare("SELECT id FROM `$table` WHERE wp_user_id=%d",$id));$data=['wp_user_id'=>$id,'email'=>$email,'full_name'=>$name,'role'=>$role,'employee_id'=>$employee,'status'=>$status];if($exists)$wpdb->update($table,$data,['wp_user_id'=>$id]);else $wpdb->insert($table,$data);
    }

    private static function tuition(array $a,string $method,array $body): mixed {
        global $wpdb;$tr=self::table_sql('tuition_records');$s=self::table_sql('students');$c=self::table_sql('courses');$ad=self::table_sql('student_admissions');$en=self::table_sql('student_enrollments');
        
        if($method==='GET')return ['records'=>self::rows("SELECT tr.id,tr.student_id AS studentId,s.code AS studentCode,s.full_name AS studentName,s.phone AS studentPhone,tr.course_id AS courseId,c.name AS courseName,tr.class_id AS classId,cl.name AS className,tr.paid_by_name AS paidByName,tr.base_amount AS baseAmount,tr.discount_type AS discountType,tr.discount_value AS discountValue,tr.discount_amount AS discountAmount,tr.final_amount AS finalAmount,tr.status,tr.note,tr.paid_at AS paidAt,tr.created_at AS createdAt FROM $tr tr JOIN $s s ON s.id=tr.student_id JOIN $c c ON c.id=tr.course_id LEFT JOIN ".self::table_sql('center_classes')." cl ON cl.id=tr.class_id ORDER BY tr.id DESC")];
        if($method==='POST'){
            $student=(int)($body['studentId']??0);$course=(int)($body['courseId']??0);$classId=(int)($body['classId']??0);$admission=isset($body['admissionId'])?(int)$body['admissionId']:0;$type=($body['discountType']??'')==='percent'?'percent':'fixed';$value=(int)($body['discountValue']??0);if(!$student||!$course||$value<0||($type==='percent'&&$value>100))return self::deny('Vui lòng chọn học viên, khóa học và nhập mức giảm hợp lệ.');
            $studentRow=self::row("SELECT id FROM $s WHERE id=%d AND status='active'",[$student]);$courseRow=self::row("SELECT id,tuition FROM $c WHERE id=%d AND status='active'",[$course]);if(!$studentRow)return self::deny('Học viên không tồn tại hoặc đã tạm ngưng.');if(!$courseRow)return self::deny('Khóa học không tồn tại hoặc đã tạm ngưng.');
            if($admission){$record=self::row("SELECT student_id AS studentId,course_id AS courseId,status,tuition_record_id AS tuitionRecordId FROM $ad WHERE id=%d",[$admission]);if(!$record||$record['status']!=='waiting_payment'||$record['tuitionRecordId']||$record['studentId']!=$student||$record['courseId']!=$course)return self::deny('Hồ sơ chưa đến bước thu học phí hoặc đã có phiếu học phí.',409);}
            $base=(int)$courseRow['tuition'];$normalized=$type==='fixed'?min($value,$base):$value;$discount=$type==='percent'?(int)round($base*$normalized/100):$normalized;$final=max(0,$base-$discount);$wpdb->query('START TRANSACTION');$ok=$wpdb->insert(self::table('tuition_records'),['student_id'=>$student,'course_id'=>$course,'class_id'=>$classId?:null,'base_amount'=>$base,'discount_type'=>$type,'discount_value'=>$normalized,'discount_amount'=>$discount,'final_amount'=>$final,'status'=>'unpaid','note'=>self::text($body,'note')]);if($ok===false){$wpdb->query('ROLLBACK');return self::fail_if_db_error()?:self::deny('Không thể tạo phiếu học phí.',500);}$id=(int)$wpdb->insert_id;if($admission)$wpdb->update(self::table('student_admissions'),['tuition_record_id'=>$id],['id'=>$admission]);$wpdb->query('COMMIT');return new WP_REST_Response(['id'=>$id,'baseAmount'=>$base,'discountAmount'=>$discount,'finalAmount'=>$final],201);
        }
        if($method==='PATCH'){
            $id=(int)($body['id']??0);$status=($body['status']??'')==='paid'?'paid':'unpaid';if(!$id)return self::deny('Mã khoản học phí không hợp lệ.');$current=self::row("SELECT status FROM $tr WHERE id=%d",[$id]);if(!$current)return self::deny('Không tìm thấy phiếu học phí.',404);if($current['status']==='paid'&&$status==='unpaid'&&$a['role']==='cashier')return self::deny('Thu ngân không có quyền hoàn tác phiếu đã xác nhận thu tiền.',403);
            if($status==='unpaid'){$admission=self::row("SELECT student_id AS studentId,class_id AS classId,status FROM $ad WHERE tuition_record_id=%d",[$id]);if($admission&&$admission['status']==='assigned'&&$a['role']!=='admin')return self::deny('Chỉ Admin mới được hoàn tác khoản thu sau khi đã xếp lớp.',409);if($admission&&$admission['status']==='assigned'&&$a['role']==='admin'){$wpdb->query('START TRANSACTION');$wpdb->update(self::table('tuition_records'),['status'=>'unpaid','paid_at'=>null,'paid_by'=>null,'paid_by_name'=>null],['id'=>$id]);$wpdb->update(self::table('student_admissions'),['status'=>'waiting_payment','class_id'=>null,'assigned_at'=>null],['tuition_record_id'=>$id]);$wpdb->update(self::table('student_enrollments'),['status'=>'completed'],['student_id'=>(int)$admission['studentId'],'class_id'=>(int)$admission['classId'],'status'=>'active']);$wpdb->query('COMMIT');return ['ok'=>true];}}
            self::query("UPDATE $tr SET status=%s,paid_at=IF(%s='paid',CURRENT_TIMESTAMP,NULL),paid_by=IF(%s='paid',%s,NULL),paid_by_name=IF(%s='paid',%s,NULL) WHERE id=%d",[$status,$status,$status,$a['user']->user_email,$status,$a['user']->display_name,$id]);self::query("UPDATE $ad SET status=%s,class_id=IF(%s='unpaid',NULL,class_id) WHERE tuition_record_id=%d AND status IN ('waiting_payment','waiting_class')",[$status==='paid'?'waiting_class':'waiting_payment',$status,$id]);return ['ok'=>true];
        }
        return self::deny('Phương thức không được hỗ trợ.',405);
    }

    private static function admissions(array $a,string $method,array $body): mixed {
        global $wpdb;$ad=self::table_sql('student_admissions');$s=self::table_sql('students');$c=self::table_sql('courses');$tr=self::table_sql('tuition_records');$cl=self::table_sql('center_classes');$en=self::table_sql('student_enrollments');$e=self::table_sql('employees');
        $canView=self::can($a,'reception.view')||self::can($a,'waiting_test.view')||self::can($a,'class_placement.view');
        $canAssign=self::can($a,'reception.manage')||self::can($a,'class_placement.manage');
        if($method==='GET'){if(!$canView)return self::deny('Bạn không có quyền xem hồ sơ tiếp nhận hoặc danh sách chờ xếp lớp.',403);return ['admissions'=>self::rows("SELECT a.id,a.student_id AS studentId,s.code AS studentCode,s.full_name AS studentName,s.phone,s.guardian_name AS guardianName,s.guardian_phone AS guardianPhone,a.course_id AS courseId,co.name AS courseName,co.tuition,a.referrer_employee_id AS referrerEmployeeId,ref.full_name AS referrerName,a.commission_percent AS commissionPercent,a.status,a.tuition_record_id AS tuitionRecordId,tr.status AS tuitionStatus,tr.final_amount AS finalAmount,a.class_id AS classId,cl.name AS className,a.created_at AS createdAt,a.tested_at AS testedAt,a.assigned_at AS assignedAt FROM $ad a JOIN $s s ON s.id=a.student_id JOIN $c co ON co.id=a.course_id LEFT JOIN $tr tr ON tr.id=a.tuition_record_id LEFT JOIN $cl cl ON cl.id=a.class_id LEFT JOIN $e ref ON ref.id=a.referrer_employee_id ORDER BY a.id DESC")];}
        if(!self::can($a,'reception.manage')&&(($body['action']??'')!=='assign_class'||!$canAssign))return self::deny('Bạn không có quyền quản lý tiếp nhận.',403);
        if($method==='POST'){$course=(int)($body['courseId']??0);$studentId=(int)($body['studentId']??0);$name=self::text($body,'fullName');$referrer=(int)($body['referrerEmployeeId']??0);$commission=(float)($body['commissionPercent']??0);if($commission<0||$commission>100)return self::deny('Tỷ lệ hoa hồng không hợp lệ.');if(!$course)return self::deny('Vui lòng chọn khóa học đăng ký.');if(!self::row("SELECT id FROM $c WHERE id=%d AND status='active'",[$course]))return self::deny('Khóa học không tồn tại hoặc đã tạm ngưng.');if($studentId>0){$existing=self::row("SELECT id,code,status FROM $s WHERE id=%d LIMIT 1",[$studentId]);if(!$existing||$existing['status']!=='active')return self::deny('Học viên không tồn tại hoặc đã tạm ngưng.',404);$wpdb->query('START TRANSACTION');$note=self::text($body,'note');self::query("UPDATE $s SET phone=%s,guardian_name=%s,guardian_phone=%s,note=IF(%s='',note,%s) WHERE id=%d",[self::text($body,'phone'),self::text($body,'guardianName'),self::text($body,'guardianPhone'),$note,$note,$studentId]);$ok=$wpdb->insert(self::table('student_admissions'),['student_id'=>$studentId,'course_id'=>$course,'referrer_employee_id'=>$referrer?:null,'commission_percent'=>$commission,'status'=>'waiting_test']);if($ok===false){$wpdb->query('ROLLBACK');return self::fail_if_db_error()?:self::deny('Không thể tạo hồ sơ tiếp nhận.',500);}$id=(int)$wpdb->insert_id;$wpdb->query('COMMIT');return new WP_REST_Response(['id'=>$id,'studentId'=>$studentId,'code'=>$existing['code']],201);}if($name==='')return self::deny('Vui lòng chọn học viên có sẵn hoặc nhập tên học viên mới.');$wpdb->query('START TRANSACTION');$code=self::next_code('student_code_sequence','students','HV');$ok=$wpdb->insert(self::table('students'),['code'=>$code,'full_name'=>$name,'phone'=>self::text($body,'phone'),'guardian_name'=>self::text($body,'guardianName'),'guardian_phone'=>self::text($body,'guardianPhone'),'status'=>'active','note'=>self::text($body,'note')]);if($ok===false){$wpdb->query('ROLLBACK');return self::fail_if_db_error()?:self::deny('Không thể lưu hồ sơ học viên.',500);}$student=(int)$wpdb->insert_id;$ok=$wpdb->insert(self::table('student_admissions'),['student_id'=>$student,'course_id'=>$course,'referrer_employee_id'=>$referrer?:null,'commission_percent'=>$commission,'status'=>'waiting_test']);if($ok===false){$wpdb->query('ROLLBACK');return self::fail_if_db_error()?:self::deny('Không thể tạo hồ sơ tiếp nhận.',500);}$id=(int)$wpdb->insert_id;$wpdb->query('COMMIT');return new WP_REST_Response(['id'=>$id,'studentId'=>$student,'code'=>$code],201);}
        if($method==='PATCH'){
            $id=(int)($body['id']??0);if(!$id)return self::deny('Mã hồ sơ tiếp nhận không hợp lệ.');
            if(($body['action']??'')==='tested'){$record=self::row("SELECT id,status FROM $ad WHERE id=%d",[$id]);if(!$record)return self::deny('Không tìm thấy hồ sơ tiếp nhận.',404);if($record['status']!=='waiting_test')return self::deny('Hồ sơ này không còn chờ test đầu vào.',409);self::query("UPDATE $ad SET status='waiting_payment',tested_at=CURRENT_TIMESTAMP WHERE id=%d",[$id]);return ['ok'=>true];}
            if(($body['action']??'')==='assign_class'){if(!$canAssign)return self::deny('Bạn không có quyền xếp lớp.',403);$classId=(int)($body['classId']??0);if(!$classId)return self::deny('Vui lòng chọn lớp học.');$record=self::row("SELECT a.student_id AS studentId,a.status,tr.status AS tuitionStatus,co.name AS courseName FROM $ad a JOIN $c co ON co.id=a.course_id LEFT JOIN $tr tr ON tr.id=a.tuition_record_id WHERE a.id=%d",[$id]);if(!$record)return self::deny('Không tìm thấy hồ sơ tiếp nhận.',404);if($record['status']!=='waiting_class'||$record['tuitionStatus']!=='paid')return self::deny('Chỉ xếp lớp sau khi đã thu học phí.',409);$class=self::row("SELECT id,teacher_id AS teacherId,capacity,(SELECT COUNT(*) FROM $en se WHERE se.class_id=$cl.id AND se.status='active') AS studentCount FROM $cl WHERE id=%d AND status='active' AND LOWER(TRIM(course_name))=LOWER(TRIM(%s))",[$classId,$record['courseName']]);if(!$class)return self::deny('Lớp không khớp khóa học hoặc đang tạm ngưng.',400);if($a['role']==='teacher'&&(int)$class['teacherId']!==(int)$a['employeeId'])return self::deny('Giáo viên chỉ xếp học viên vào lớp mình phụ trách.',403);if((int)$class['studentCount']>=(int)$class['capacity'])return self::deny('Lớp đã đủ sĩ số.',409);$wpdb->query('START TRANSACTION');$sql='INSERT INTO '.self::table_sql('student_enrollments').' (student_id,class_id,status) VALUES (%d,%d,\'active\') ON DUPLICATE KEY UPDATE status=\'active\'';$wpdb->query($wpdb->prepare($sql,(int)$record['studentId'],$classId));self::query("UPDATE $ad SET status='assigned',class_id=%d,assigned_at=CURRENT_TIMESTAMP WHERE id=%d",[$classId,$id]);$wpdb->query('COMMIT');return ['ok'=>true];}
            return self::deny('Thao tác tiếp nhận không hợp lệ.');
        }
        return self::deny('Phương thức không được hỗ trợ.',405);
    }
}

register_activation_hook(__FILE__, ['HP_Center_Plugin', 'activate']);
add_action('plugins_loaded', ['HP_Center_Plugin', 'init']);
