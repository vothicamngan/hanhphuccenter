<?php
if (!defined('ABSPATH')) { exit; }

final class HP_Entrance_Test_Api {
    private static function t(string $name): string { global $wpdb; return $wpdb->prefix . 'hpc_' . $name; }
    private static function ts(string $name): string { return '`' . esc_sql(self::t($name)) . '`'; }

    public static function ensure_schema(): void {
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        $collate = $wpdb->get_charset_collate();
        $sql = [];
        $sql[] = "CREATE TABLE " . self::ts('entrance_exams') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, code varchar(64) NOT NULL, title varchar(255) NOT NULL, course_id bigint(20) unsigned NULL, status varchar(32) NOT NULL DEFAULT 'active', listening_minutes int NOT NULL DEFAULT 30, reading_minutes int NOT NULL DEFAULT 35, speaking_minutes int NOT NULL DEFAULT 2, note varchar(2000) NOT NULL DEFAULT '', created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY  (id), UNIQUE KEY code (code), KEY course_id (course_id), KEY status (status)) {$collate};";
        $sql[] = "CREATE TABLE " . self::ts('entrance_exam_parts') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, exam_id bigint(20) unsigned NOT NULL, skill varchar(32) NOT NULL DEFAULT 'reading', part_number int NOT NULL DEFAULT 1, title varchar(255) NOT NULL DEFAULT '', instructions longtext NOT NULL, stimulus longtext NOT NULL, audio_path varchar(500) NOT NULL DEFAULT '', image_path varchar(500) NOT NULL DEFAULT '', shared_options longtext NOT NULL, sort_order int NOT NULL DEFAULT 0, PRIMARY KEY  (id), KEY exam_id (exam_id)) {$collate};";
        $sql[] = "CREATE TABLE " . self::ts('entrance_exam_questions') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, part_id bigint(20) unsigned NOT NULL, question_number int NOT NULL DEFAULT 1, question_type varchar(32) NOT NULL DEFAULT 'mcq', prompt longtext NOT NULL, image_path varchar(500) NOT NULL DEFAULT '', points int NOT NULL DEFAULT 1, options_json longtext NOT NULL, correct_answer varchar(255) NOT NULL DEFAULT '', min_words int NOT NULL DEFAULT 0, max_words int NOT NULL DEFAULT 0, max_record_seconds int NOT NULL DEFAULT 120, sort_order int NOT NULL DEFAULT 0, PRIMARY KEY  (id), KEY part_id (part_id)) {$collate};";
        $sql[] = "CREATE TABLE " . self::ts('entrance_test_attempts') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, admission_id bigint(20) unsigned NOT NULL, exam_id bigint(20) unsigned NOT NULL, student_id bigint(20) unsigned NOT NULL, status varchar(32) NOT NULL DEFAULT 'in_progress', auto_score decimal(8,2) NOT NULL DEFAULT 0, manual_score decimal(8,2) NOT NULL DEFAULT 0, max_auto_score decimal(8,2) NOT NULL DEFAULT 0, started_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, submitted_at datetime NULL, reviewed_at datetime NULL, reviewed_by varchar(320) NOT NULL DEFAULT '', review_note varchar(2000) NOT NULL DEFAULT '', PRIMARY KEY  (id), UNIQUE KEY admission_attempt (admission_id), KEY exam_id (exam_id), KEY student_id (student_id), KEY status (status)) {$collate};";
        $sql[] = "CREATE TABLE " . self::ts('entrance_test_answers') . " (id bigint(20) unsigned NOT NULL AUTO_INCREMENT, attempt_id bigint(20) unsigned NOT NULL, question_id bigint(20) unsigned NOT NULL, answer_key varchar(16) NOT NULL DEFAULT '', answer_text longtext NOT NULL, audio_path varchar(500) NOT NULL DEFAULT '', is_correct tinyint NULL, points_awarded decimal(8,2) NOT NULL DEFAULT 0, PRIMARY KEY  (id), UNIQUE KEY attempt_question (attempt_id, question_id), KEY attempt_id (attempt_id)) {$collate};";
        foreach ($sql as $statement) { dbDelta($statement); }
        $courses = self::t('courses');
        $found = $wpdb->get_var($wpdb->prepare("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s AND COLUMN_NAME='entrance_exam_id' LIMIT 1", $courses));
        if (!$found) { $wpdb->query("ALTER TABLE " . self::ts('courses') . " ADD COLUMN entrance_exam_id bigint(20) unsigned NULL"); }
        $exams = self::t('entrance_exams');
        $hasSeconds = $wpdb->get_var($wpdb->prepare("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s AND COLUMN_NAME='speaking_seconds' LIMIT 1", $exams));
        $hasMinutes = $wpdb->get_var($wpdb->prepare("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s AND COLUMN_NAME='speaking_minutes' LIMIT 1", $exams));
        if ($hasSeconds && !$hasMinutes) {
            $wpdb->query("ALTER TABLE " . self::ts('entrance_exams') . " ADD COLUMN speaking_minutes int NOT NULL DEFAULT 2");
            $wpdb->query("UPDATE " . self::ts('entrance_exams') . " SET speaking_minutes = GREATEST(1, CEIL(speaking_seconds / 60))");
            $wpdb->query("ALTER TABLE " . self::ts('entrance_exams') . " DROP COLUMN speaking_seconds");
        }
    }

    private static function deny(string $message, int $status = 400): WP_Error { return new WP_Error('hpc_request_error', $message, ['status' => $status]); }
    private static function can(array $access, string $permission): bool { return $access['role'] === 'admin' || in_array($permission, $access['permissions'] ?? [], true); }
    private static function text(array $body, string $key, string $default = ''): string { return sanitize_text_field(trim((string)($body[$key] ?? $default))); }
    private static function num($value): int { return (int)$value; }
    private static function rows(string $sql, array $args = []): array { global $wpdb; return $wpdb->get_results($args ? $wpdb->prepare($sql, $args) : $sql, ARRAY_A) ?: []; }
    private static function row(string $sql, array $args = []): ?array { global $wpdb; $value = $wpdb->get_row($args ? $wpdb->prepare($sql, $args) : $sql, ARRAY_A); return $value ?: null; }

    private static function infer_media_extension(string $base64, string $fallback = 'webm', string $originalName = ''): string {
        $map = [
            'audio/mpeg' => 'mp3', 'audio/mp3' => 'mp3', 'audio/wav' => 'wav', 'audio/x-wav' => 'wav',
            'audio/wave' => 'wav', 'audio/webm' => 'webm', 'audio/ogg' => 'ogg', 'audio/mp4' => 'm4a',
            'audio/x-m4a' => 'm4a', 'audio/aac' => 'aac',
        ];
        if (preg_match('#^data:([^;]+);base64,#i', $base64, $m)) {
            $mime = strtolower($m[1]);
            if (isset($map[$mime])) return $map[$mime];
        }
        if ($originalName !== '' && preg_match('/\.([a-z0-9]+)$/i', $originalName, $m)) {
            $ext = strtolower($m[1]);
            if (in_array($ext, ['mp3', 'wav', 'webm', 'ogg', 'm4a', 'aac'], true)) return $ext;
        }
        return $fallback;
    }

    private static function save_base64(string $subdir, string $filename, string $base64): string {
        $cleaned = preg_replace('#^data:[^;]+;base64,#', '', $base64);
        $upload = wp_upload_dir();
        $relative = 'hpc-entrance-tests/' . trim($subdir, '/');
        $dir = trailingslashit($upload['basedir']) . $relative;
        wp_mkdir_p($dir);
        file_put_contents($dir . '/' . $filename, base64_decode($cleaned));
        return trailingslashit($upload['baseurl']) . $relative . '/' . $filename;
    }

    private static function normalize_answer(string $value): string { return preg_replace('/\s+/u', ' ', mb_strtolower(trim($value))); }
    private static function grade(string $type, string $correct, string $key, string $text, int $points): array {
        if ($type === 'writing' || $type === 'speaking') return ['is_correct' => null, 'points_awarded' => 0];
        if ($type === 'mcq' || $type === 'matching') {
            $ok = strtoupper(trim($correct)) !== '' && strtoupper(trim($key)) === strtoupper(trim($correct));
            return ['is_correct' => $ok ? 1 : 0, 'points_awarded' => $ok ? $points : 0];
        }
        if ($type === 'fill') {
            $expectedKey = strtoupper(trim($correct));
            $givenKey = strtoupper(trim($key));
            if ($givenKey !== '' && preg_match('/^[A-Z0-9]$/', $expectedKey)) {
                $ok = $givenKey === $expectedKey;
                return ['is_correct' => $ok ? 1 : 0, 'points_awarded' => $ok ? $points : 0];
            }
            $given = self::normalize_answer($text !== '' ? $text : $key);
            $accepted = array_filter(array_map(fn($item) => self::normalize_answer($item), explode('|', $correct)));
            $ok = in_array($given, $accepted, true);
            return ['is_correct' => $ok ? 1 : 0, 'points_awarded' => $ok ? $points : 0];
        }
        return ['is_correct' => 0, 'points_awarded' => 0];
    }

    private static function load_bundle(int $examId, bool $includeAnswers): ?array {
        $exams = self::ts('entrance_exams'); $partsT = self::ts('entrance_exam_parts'); $questionsT = self::ts('entrance_exam_questions');
        $exam = self::row("SELECT id,code,title,course_id AS courseId,status,listening_minutes AS listeningMinutes,reading_minutes AS readingMinutes,speaking_minutes AS speakingMinutes,note FROM $exams WHERE id=%d", [$examId]);
        if (!$exam) return null;
        $parts = self::rows("SELECT id,exam_id AS examId,skill,part_number AS partNumber,title,instructions,stimulus,audio_path AS audioPath,image_path AS imagePath,shared_options AS sharedOptions,sort_order AS sortOrder FROM $partsT WHERE exam_id=%d ORDER BY sort_order,id", [$examId]);
        $partIds = array_map(fn($part) => (int)$part['id'], $parts);
        $questions = [];
        if ($partIds) {
            $placeholders = implode(',', array_fill(0, count($partIds), '%d'));
            $questions = self::rows("SELECT id,part_id AS partId,question_number AS questionNumber,question_type AS questionType,prompt,image_path AS imagePath,points,options_json AS optionsJson,correct_answer AS correctAnswer,min_words AS minWords,max_words AS maxWords,max_record_seconds AS maxRecordSeconds,sort_order AS sortOrder FROM $questionsT WHERE part_id IN ($placeholders) ORDER BY sort_order,id", $partIds);
        }
        $questionRows = array_map(function ($question) use ($includeAnswers) {
            $options = json_decode((string)$question['optionsJson'], true);
            return [
                'id' => (int)$question['id'], 'partId' => (int)$question['partId'], 'questionNumber' => (int)$question['questionNumber'],
                'questionType' => $question['questionType'], 'prompt' => $question['prompt'], 'imagePath' => $question['imagePath'],
                'points' => (int)$question['points'], 'options' => is_array($options) ? $options : [],
                'correctAnswer' => $includeAnswers ? (string)$question['correctAnswer'] : '',
                'minWords' => (int)$question['minWords'], 'maxWords' => (int)$question['maxWords'], 'maxRecordSeconds' => (int)$question['maxRecordSeconds'], 'sortOrder' => (int)$question['sortOrder'],
            ];
        }, $questions);
        return [
            'id' => (int)$exam['id'], 'code' => $exam['code'], 'title' => $exam['title'], 'courseId' => $exam['courseId'] ? (int)$exam['courseId'] : null,
            'status' => $exam['status'], 'listeningMinutes' => (int)$exam['listeningMinutes'], 'readingMinutes' => (int)$exam['readingMinutes'],
            'speakingMinutes' => (int)$exam['speakingMinutes'], 'note' => $exam['note'],
            'parts' => array_map(function ($part) use ($questionRows) {
                $shared = json_decode((string)$part['sharedOptions'], true);
                return [
                    'id' => (int)$part['id'], 'examId' => (int)$part['examId'], 'skill' => $part['skill'], 'partNumber' => (int)$part['partNumber'],
                    'title' => $part['title'], 'instructions' => $part['instructions'], 'stimulus' => $part['stimulus'],
                    'audioPath' => $part['audioPath'], 'imagePath' => $part['imagePath'], 'sharedOptions' => is_array($shared) ? $shared : [], 'sortOrder' => (int)$part['sortOrder'],
                    'questions' => array_values(array_filter($questionRows, fn($q) => $q['partId'] === (int)$part['id'])),
                ];
            }, $parts),
        ];
    }

    public static function exams(array $access, string $method, array $body, WP_REST_Request $request): mixed {
        self::ensure_schema();
        $canManage = self::can($access, 'entrance_exam.manage');
        if (!self::can($access, 'entrance_exam.view') && !$canManage) return self::deny('Bạn không có quyền xem đề test đầu vào.', 403);
        global $wpdb;
        $exams = self::ts('entrance_exams'); $courses = self::ts('courses'); $parts = self::ts('entrance_exam_parts'); $questions = self::ts('entrance_exam_questions');
        $examId = (int)($request->get_param('examId') ?: ($body['examId'] ?? 0));
        if ($method === 'GET') {
            if ($examId > 0) {
                $bundle = self::load_bundle($examId, $canManage);
                return $bundle ? ['exam' => $bundle] : self::deny('Không tìm thấy đề thi.', 404);
            }
            return ['exams' => self::rows("SELECT e.id,e.code,e.title,e.status,e.listening_minutes AS listeningMinutes,e.reading_minutes AS readingMinutes,e.speaking_minutes AS speakingMinutes,(SELECT COUNT(*) FROM $parts p WHERE p.exam_id=e.id) AS partCount,(SELECT COUNT(*) FROM $questions q INNER JOIN $parts p ON p.id=q.part_id WHERE p.exam_id=e.id) AS questionCount,(SELECT COUNT(*) FROM $courses c WHERE c.entrance_exam_id=e.id) AS linkedCourseCount FROM $exams e ORDER BY e.id DESC")];
        }
        if (!$canManage) return self::deny('Bạn không có quyền sửa đề test đầu vào.', 403);
        if ($method === 'DELETE') {
            $id = (int)($body['id'] ?? 0);
            if (!$id) return self::deny('Thiếu mã đề thi.');
            $wpdb->query('START TRANSACTION');
            $partIds = array_map(fn($row) => (int)$row['id'], self::rows("SELECT id FROM $parts WHERE exam_id=%d", [$id]));
            if ($partIds) { $wpdb->query('DELETE FROM ' . $questions . ' WHERE part_id IN (' . implode(',', array_map('intval', $partIds)) . ')'); }
            $wpdb->delete(self::t('entrance_exam_parts'), ['exam_id' => $id]);
            $wpdb->query($wpdb->prepare("UPDATE $courses SET entrance_exam_id=NULL WHERE entrance_exam_id=%d", $id));
            $wpdb->delete(self::t('entrance_exams'), ['id' => $id]);
            $wpdb->query('COMMIT');
            return ['ok' => true];
        }
        if ($method === 'POST' && ($body['action'] ?? '') === 'upload_part_audio') {
            $partId = (int)($body['partId'] ?? 0);
            $base64 = (string)($body['audioData'] ?? '');
            if (!$partId || $base64 === '') return self::deny('Thiếu phần thi hoặc file audio.');
            $ext = self::infer_media_extension($base64, 'webm', self::text($body, 'originalName'));
            $audioPath = self::save_base64('audio', 'part-' . $partId . '-' . time() . '.' . $ext, $base64);
            $wpdb->update(self::t('entrance_exam_parts'), ['audio_path' => $audioPath], ['id' => $partId]);
            return ['ok' => true, 'audioPath' => $audioPath];
        }
        if ($method === 'POST' && in_array((string)($body['action'] ?? ''), ['add_part_bundle', 'add_listening_part'], true)) {
            global $wpdb;
            $parentExamId = (int)($body['examId'] ?? $examId);
            $skill = (($body['action'] ?? '') === 'add_listening_part') ? 'listening' : self::text($body, 'skill', 'reading');
            $base64 = (string)($body['audioData'] ?? '');
            $rawQuestions = is_array($body['questions'] ?? null) ? $body['questions'] : [];
            $allowedSkills = ['listening', 'reading', 'writing', 'speaking'];
            if (!$parentExamId) return self::deny('Thiếu đề thi.');
            if (!in_array($skill, $allowedSkills, true)) return self::deny('Kỹ năng phần thi không hợp lệ.');
            if ($skill === 'listening' && $base64 === '') return self::deny('Phần nghe cần một file audio cho tất cả câu hỏi.');
            if (!$rawQuestions) return self::deny('Thêm ít nhất một câu hỏi trong phần.');
            $types = ['mcq', 'matching', 'fill', 'writing', 'speaking'];
            $wpdb->query('START TRANSACTION');
            $shared = isset($body['sharedOptions']) && is_array($body['sharedOptions']) ? wp_json_encode($body['sharedOptions']) : '[]';
            $wpdb->insert(self::t('entrance_exam_parts'), ['exam_id' => $parentExamId, 'skill' => $skill, 'part_number' => max(1, (int)($body['partNumber'] ?? 1)), 'title' => self::text($body, 'title'), 'instructions' => sanitize_textarea_field((string)($body['instructions'] ?? '')), 'stimulus' => sanitize_textarea_field((string)($body['stimulus'] ?? '')), 'shared_options' => $shared, 'sort_order' => (int)($body['sortOrder'] ?? 0)]);
            $partId = (int)$wpdb->insert_id;
            if ($skill === 'listening' && $base64 !== '') {
                $ext = self::infer_media_extension($base64, 'webm', self::text($body, 'audioFileName'));
                $audioPath = self::save_base64('audio', 'part-' . $partId . '-' . time() . '.' . $ext, $base64);
                $wpdb->update(self::t('entrance_exam_parts'), ['audio_path' => $audioPath], ['id' => $partId]);
            }
            $saved = 0;
            foreach ($rawQuestions as $index => $item) {
                if (!is_array($item)) continue;
                $qtype = in_array((string)($item['questionType'] ?? ''), $types, true) ? (string)$item['questionType'] : 'mcq';
                $optArr = isset($item['options']) && is_array($item['options']) ? $item['options'] : [];
                $prompt = sanitize_textarea_field((string)($item['prompt'] ?? ''));
                $clozeChoice = $qtype === 'fill' && count($optArr) > 0;
                if ($prompt === '' && !$clozeChoice) continue;
                $options = wp_json_encode($optArr);
                $num = max(1, (int)($item['questionNumber'] ?? ($index + 1)));
                $wpdb->insert(self::t('entrance_exam_questions'), ['part_id' => $partId, 'question_number' => $num, 'question_type' => $qtype, 'prompt' => $prompt, 'points' => max(1, (int)($item['points'] ?? 1)), 'options_json' => $options, 'correct_answer' => self::text($item, 'correctAnswer'), 'min_words' => (int)($item['minWords'] ?? 0), 'max_words' => (int)($item['maxWords'] ?? 0), 'max_record_seconds' => (int)($item['maxRecordSeconds'] ?? 120), 'sort_order' => $num]);
                $saved++;
            }
            if ($saved < 1) { $wpdb->query('ROLLBACK'); return self::deny('Thêm câu có nội dung, hoặc điền từ kèm lựa chọn A/B/C.'); }
            $wpdb->query('COMMIT');
            return new WP_REST_Response(['partId' => $partId, 'questionCount' => $saved], 201);
        }
        if ($method === 'POST' && ($body['action'] ?? '') === 'add_part') {
            return self::deny('Dùng form «Thêm phần thi» để tạo part kèm nhiều câu hỏi (action add_part_bundle).', 400);
        }
        if ($method === 'POST' && ($body['action'] ?? '') === 'add_question') {
            $partId = (int)($body['partId'] ?? 0);
            if (!$partId) return self::deny('Thiếu phần thi.');
            $type = in_array((string)($body['questionType'] ?? ''), ['mcq', 'matching', 'fill', 'writing', 'speaking'], true) ? (string)$body['questionType'] : 'mcq';
            $options = isset($body['options']) && is_array($body['options']) ? wp_json_encode($body['options']) : '[]';
            $wpdb->insert(self::t('entrance_exam_questions'), ['part_id' => $partId, 'question_number' => max(1, (int)($body['questionNumber'] ?? 1)), 'question_type' => $type, 'prompt' => sanitize_textarea_field((string)($body['prompt'] ?? '')), 'points' => max(1, (int)($body['points'] ?? 1)), 'options_json' => $options, 'correct_answer' => self::text($body, 'correctAnswer'), 'min_words' => (int)($body['minWords'] ?? 0), 'max_words' => (int)($body['maxWords'] ?? 0), 'max_record_seconds' => (int)($body['maxRecordSeconds'] ?? 120), 'sort_order' => (int)($body['sortOrder'] ?? 0)]);
            return new WP_REST_Response(['id' => (int)$wpdb->insert_id], 201);
        }
        if ($method === 'POST') {
            $title = self::text($body, 'title');
            if ($title === '') return self::deny('Vui lòng nhập tên đề thi.');
            $code = self::text($body, 'code') ?: ('DE-' . strtoupper(dechex(time())));
            $speakingMinutes = (int)($body['speakingMinutes'] ?? 0) ?: (int)ceil(((int)($body['speakingSeconds'] ?? 0)) / 60) ?: 2;
            $wpdb->insert(self::t('entrance_exams'), ['code' => $code, 'title' => $title, 'course_id' => null, 'status' => ($body['status'] ?? '') === 'inactive' ? 'inactive' : 'active', 'listening_minutes' => (int)($body['listeningMinutes'] ?? 30), 'reading_minutes' => (int)($body['readingMinutes'] ?? 35), 'speaking_minutes' => max(1, $speakingMinutes), 'note' => self::text($body, 'note')]);
            $id = (int)$wpdb->insert_id;
            return new WP_REST_Response(['id' => $id, 'code' => $code], 201);
        }
        if ($method === 'PATCH') {
            if (($body['action'] ?? '') === 'update_exam') {
                $id = (int)($body['id'] ?? 0);
                if (!$id) return self::deny('Thiếu mã đề thi.');
                $speakingMinutes = (int)($body['speakingMinutes'] ?? 0) ?: (int)ceil(((int)($body['speakingSeconds'] ?? 0)) / 60) ?: 2;
                $wpdb->update(self::t('entrance_exams'), ['title' => self::text($body, 'title'), 'status' => ($body['status'] ?? '') === 'inactive' ? 'inactive' : 'active', 'listening_minutes' => (int)($body['listeningMinutes'] ?? 30), 'reading_minutes' => (int)($body['readingMinutes'] ?? 35), 'speaking_minutes' => max(1, $speakingMinutes), 'note' => self::text($body, 'note')], ['id' => $id]);
                return ['ok' => true];
            }
            if (($body['action'] ?? '') === 'update_part') {
                $id = (int)($body['id'] ?? 0);
                if (!$id) return self::deny('Thiếu phần thi.');
                $shared = isset($body['sharedOptions']) && is_array($body['sharedOptions']) ? wp_json_encode($body['sharedOptions']) : '[]';
                $wpdb->update(self::t('entrance_exam_parts'), ['skill' => self::text($body, 'skill', 'reading'), 'part_number' => max(1, (int)($body['partNumber'] ?? 1)), 'title' => self::text($body, 'title'), 'instructions' => sanitize_textarea_field((string)($body['instructions'] ?? '')), 'stimulus' => sanitize_textarea_field((string)($body['stimulus'] ?? '')), 'shared_options' => $shared, 'sort_order' => (int)($body['sortOrder'] ?? 0)], ['id' => $id]);
                return ['ok' => true];
            }
            if (($body['action'] ?? '') === 'update_question') {
                $id = (int)($body['id'] ?? 0);
                if (!$id) return self::deny('Thiếu câu hỏi.');
                $type = in_array((string)($body['questionType'] ?? ''), ['mcq', 'matching', 'fill', 'writing', 'speaking'], true) ? (string)$body['questionType'] : 'mcq';
                $options = isset($body['options']) && is_array($body['options']) ? wp_json_encode($body['options']) : '[]';
                $wpdb->update(self::t('entrance_exam_questions'), ['question_number' => max(1, (int)($body['questionNumber'] ?? 1)), 'question_type' => $type, 'prompt' => sanitize_textarea_field((string)($body['prompt'] ?? '')), 'points' => max(1, (int)($body['points'] ?? 1)), 'options_json' => $options, 'correct_answer' => self::text($body, 'correctAnswer'), 'min_words' => (int)($body['minWords'] ?? 0), 'max_words' => (int)($body['maxWords'] ?? 0), 'max_record_seconds' => (int)($body['maxRecordSeconds'] ?? 120), 'sort_order' => (int)($body['sortOrder'] ?? 0)], ['id' => $id]);
                return ['ok' => true];
            }
            return self::deny('Thao tác không hợp lệ.', 400);
        }
        return self::deny('Phương thức không được hỗ trợ.', 405);
    }

    public static function tests(array $access, string $method, array $body, WP_REST_Request $request): mixed {
        self::ensure_schema();
        $admissions = self::ts('student_admissions'); $courses = self::ts('courses');
        $admissionId = (int)($request->get_param('admissionId') ?: ($body['admissionId'] ?? 0));
        $attemptId = (int)($request->get_param('attemptId') ?: ($body['attemptId'] ?? 0));
        $includeAnswers = self::can($access, 'entrance_test.manage') && (string)$request->get_param('review') === '1';
        $attempts = self::ts('entrance_test_attempts'); $answersT = self::ts('entrance_test_answers');
        if ($method === 'GET') {
            if (!self::can($access, 'entrance_test.view') && !self::can($access, 'entrance_test.manage')) return self::deny('Bạn không có quyền xem bài test.', 403);
            $attempt = $attemptId > 0 ? self::row("SELECT id,admission_id AS admissionId,exam_id AS examId,student_id AS studentId,status,auto_score AS autoScore,manual_score AS manualScore,max_auto_score AS maxAutoScore,started_at AS startedAt,submitted_at AS submittedAt,review_note AS reviewNote FROM $attempts WHERE id=%d", [$attemptId])
                : ($admissionId > 0 ? self::row("SELECT id,admission_id AS admissionId,exam_id AS examId,student_id AS studentId,status,auto_score AS autoScore,manual_score AS manualScore,max_auto_score AS maxAutoScore,started_at AS startedAt,submitted_at AS submittedAt,review_note AS reviewNote FROM $attempts WHERE admission_id=%d", [$admissionId]) : null);
            if (!$attempt && $admissionId > 0) {
                $admission = self::row("SELECT a.course_id AS courseId,co.name AS courseName FROM $admissions a INNER JOIN $courses co ON co.id=a.course_id WHERE a.id=%d", [$admissionId]);
                $examLink = $admission ? self::row("SELECT COALESCE(entrance_exam_id,0) AS examId FROM $courses WHERE id=%d", [$admission['courseId']]) : null;
                $picked = (int)$request->get_param('examId');
                $examId = $picked > 0 ? $picked : (int)($examLink['examId'] ?? 0);
                $examOptions = [];
                if (self::can($access, 'entrance_test.manage')) {
                    $examsT = self::ts('entrance_exams');
                    $examOptions = self::rows("SELECT id,title,code FROM $examsT WHERE status='active' ORDER BY id DESC");
                }
                return [
                    'attempt' => null,
                    'exam' => $examId > 0 ? self::load_bundle($examId, $includeAnswers) : null,
                    'courseId' => (int)($admission['courseId'] ?? 0),
                    'courseName' => (string)($admission['courseName'] ?? ''),
                    'courseExamId' => (int)($examLink['examId'] ?? 0),
                    'examOptions' => $examOptions,
                ];
            }
            if (!$attempt) return self::deny('Không tìm thấy bài làm.', 404);
            return ['attempt' => $attempt, 'exam' => self::load_bundle((int)$attempt['examId'], $includeAnswers), 'answers' => self::rows("SELECT question_id AS questionId,answer_key AS answerKey,answer_text AS answerText,audio_path AS audioPath,is_correct AS isCorrect,points_awarded AS pointsAwarded FROM $answersT WHERE attempt_id=%d", [(int)$attempt['id']])];
        }
        if (!self::can($access, 'entrance_test.manage')) return self::deny('Bạn không có quyền vận hành bài test đầu vào.', 403);
        global $wpdb;
        if ($method === 'POST' && ($body['action'] ?? '') === 'new_attempt') {
            if (!$admissionId) return self::deny('Thiếu hồ sơ tiếp nhận.');
            $admission = self::row("SELECT student_id AS studentId,course_id AS courseId,status FROM $admissions WHERE id=%d", [$admissionId]);
            if (!$admission) return self::deny('Không tìm thấy hồ sơ tiếp nhận.', 404);
            if ($admission['status'] !== 'waiting_test') return self::deny('Chỉ tạo bài test mới khi hồ sơ đang chờ test đầu vào.', 409);
            $examLink = self::row("SELECT entrance_exam_id AS examId FROM $courses WHERE id=%d", [$admission['courseId']]);
            $examId = (int)($examLink['examId'] ?? 0);
            $picked = (int)($body['examId'] ?? 0);
            if (!$examId && $picked > 0) $examId = $picked;
            if (!$examId) {
                $prior = self::row("SELECT exam_id AS examId FROM $attempts WHERE admission_id=%d", [$admissionId]);
                $examId = (int)($prior['examId'] ?? 0);
            }
            if (!$examId) return self::deny('Chọn đề test trước khi làm bài mới.', 409);
            $bundle = self::load_bundle($examId, true);
            if (!$bundle) return self::deny('Đề test không tồn tại.', 404);
            $maxAuto = 0;
            foreach ($bundle['parts'] ?? [] as $part) foreach ($part['questions'] ?? [] as $question) if (!in_array($question['questionType'], ['writing', 'speaking'], true)) $maxAuto += (int)$question['points'];
            $wpdb->query('START TRANSACTION');
            $old = self::row("SELECT id FROM $attempts WHERE admission_id=%d", [$admissionId]);
            if ($old) {
                $wpdb->delete(self::t('entrance_test_answers'), ['attempt_id' => (int)$old['id']]);
                $wpdb->delete(self::t('entrance_test_attempts'), ['id' => (int)$old['id']]);
            }
            $wpdb->insert(self::t('entrance_test_attempts'), ['admission_id' => $admissionId, 'exam_id' => $examId, 'student_id' => (int)$admission['studentId'], 'max_auto_score' => $maxAuto]);
            $wpdb->query('COMMIT');
            return new WP_REST_Response(['attemptId' => (int)$wpdb->insert_id], 201);
        }
        if ($method === 'POST' && ($body['action'] ?? '') === 'start') {
            if (!$admissionId) return self::deny('Thiếu hồ sơ tiếp nhận.');
            $admission = self::row("SELECT student_id AS studentId,course_id AS courseId,status FROM $admissions WHERE id=%d", [$admissionId]);
            if (!$admission) return self::deny('Không tìm thấy hồ sơ tiếp nhận.', 404);
            if ($admission['status'] !== 'waiting_test') return self::deny('Hồ sơ không còn ở bước test đầu vào.', 409);
            $examLink = self::row("SELECT entrance_exam_id AS examId FROM $courses WHERE id=%d", [$admission['courseId']]);
            $examId = (int)($examLink['examId'] ?? 0);
            $picked = (int)($body['examId'] ?? 0);
            if (!$examId && $picked > 0) $examId = $picked;
            if (!$examId) return self::deny('Chọn đề test (khóa học chưa gắn đề mặc định).', 409);
            if (!self::row("SELECT id FROM " . self::ts('entrance_exams') . " WHERE id=%d", [$examId])) return self::deny('Đề test không tồn tại.', 404);
            $existing = self::row("SELECT id FROM $attempts WHERE admission_id=%d", [$admissionId]);
            if ($existing) return ['attemptId' => (int)$existing['id'], 'resumed' => true];
            $bundle = self::load_bundle($examId, true);
            $maxAuto = 0;
            foreach ($bundle['parts'] ?? [] as $part) foreach ($part['questions'] ?? [] as $question) if (!in_array($question['questionType'], ['writing', 'speaking'], true)) $maxAuto += (int)$question['points'];
            $wpdb->insert(self::t('entrance_test_attempts'), ['admission_id' => $admissionId, 'exam_id' => $examId, 'student_id' => (int)$admission['studentId'], 'max_auto_score' => $maxAuto]);
            return new WP_REST_Response(['attemptId' => (int)$wpdb->insert_id], 201);
        }
        $currentAttemptId = (int)($body['attemptId'] ?? 0);
        if ($method === 'POST' && ($body['action'] ?? '') === 'save_answer') {
            $questionId = (int)($body['questionId'] ?? 0);
            if (!$currentAttemptId || !$questionId) return self::deny('Thiếu bài làm hoặc câu hỏi.');
            $attempt = self::row("SELECT status FROM $attempts WHERE id=%d", [$currentAttemptId]);
            if (!$attempt || $attempt['status'] !== 'in_progress') return self::deny('Bài làm đã nộp hoặc không tồn tại.', 409);
            $audioPath = '';
            if (!empty($body['audioData'])) $audioPath = self::save_base64('recordings/' . $currentAttemptId, 'q-' . $questionId . '-' . time() . '.webm', (string)$body['audioData']);
            $wpdb->query($wpdb->prepare("INSERT INTO $answersT (attempt_id,question_id,answer_key,answer_text,audio_path) VALUES (%d,%d,%s,%s,%s) ON DUPLICATE KEY UPDATE answer_key=VALUES(answer_key),answer_text=VALUES(answer_text),audio_path=IF(VALUES(audio_path)='',audio_path,VALUES(audio_path))", [$currentAttemptId, $questionId, self::text($body, 'answerKey'), sanitize_textarea_field((string)($body['answerText'] ?? '')), $audioPath]));
            return ['ok' => true, 'audioPath' => $audioPath ?: null];
        }
        if ($method === 'POST' && ($body['action'] ?? '') === 'submit') {
            $attempt = self::row("SELECT id,admission_id AS admissionId,exam_id AS examId,status FROM $attempts WHERE id=%d", [$currentAttemptId]);
            if (!$attempt || $attempt['status'] !== 'in_progress') return self::deny('Bài làm đã nộp hoặc không tồn tại.', 409);
            $bundle = self::load_bundle((int)$attempt['examId'], true);
            if (!$bundle) return self::deny('Không tìm thấy đề thi.', 404);
            $saved = self::rows("SELECT question_id AS questionId,answer_key AS answerKey,answer_text AS answerText FROM $answersT WHERE attempt_id=%d", [$currentAttemptId]);
            $map = [];
            foreach ($saved as $item) $map[(int)$item['questionId']] = $item;
            $autoScore = 0;
            foreach ($bundle['parts'] as $part) foreach ($part['questions'] as $question) {
                $item = $map[$question['id']] ?? ['answerKey' => '', 'answerText' => ''];
                $graded = self::grade($question['questionType'], $question['correctAnswer'], (string)$item['answerKey'], (string)$item['answerText'], (int)$question['points']);
                $autoScore += $graded['points_awarded'];
                $wpdb->update(self::t('entrance_test_answers'), ['is_correct' => $graded['is_correct'], 'points_awarded' => $graded['points_awarded']], ['attempt_id' => $currentAttemptId, 'question_id' => $question['id']]);
            }
            $wpdb->update(self::t('entrance_test_attempts'), ['status' => 'submitted', 'auto_score' => $autoScore, 'submitted_at' => current_time('mysql')], ['id' => $currentAttemptId]);
            return ['ok' => true, 'autoScore' => $autoScore];
        }
        if ($method === 'PATCH' && ($body['action'] ?? '') === 'link_course_exam') {
            $courseId = (int)($body['courseId'] ?? 0);
            $examId = (int)($body['examId'] ?? 0);
            if (!$courseId || !$examId) return self::deny('Thiếu khóa học hoặc đề test.');
            if (!self::row("SELECT id FROM $courses WHERE id=%d", [$courseId])) return self::deny('Không tìm thấy khóa học.', 404);
            if (!self::row("SELECT id FROM " . self::ts('entrance_exams') . " WHERE id=%d", [$examId])) return self::deny('Không tìm thấy đề thi.', 404);
            $wpdb->update(self::t('courses'), ['entrance_exam_id' => $examId], ['id' => $courseId]);
            return ['ok' => true];
        }
        if ($method === 'PATCH' && ($body['action'] ?? '') === 'review') {
            if (!$currentAttemptId) return self::deny('Thiếu bài làm.');
            $manualScore = (float)($body['manualScore'] ?? -1);
            if (!is_finite($manualScore) || $manualScore < 0) return self::deny('Điểm chấm tay không hợp lệ.');
            $wpdb->update(self::t('entrance_test_attempts'), ['manual_score' => $manualScore, 'review_note' => self::text($body, 'reviewNote'), 'reviewed_at' => current_time('mysql'), 'reviewed_by' => $access['user']->user_email, 'status' => 'reviewed'], ['id' => $currentAttemptId]);
            if (!empty($body['advanceAdmission'])) {
                $attempt = self::row("SELECT admission_id AS admissionId FROM $attempts WHERE id=%d", [$currentAttemptId]);
                if ($attempt) $wpdb->query($wpdb->prepare("UPDATE $admissions SET status='waiting_payment',tested_at=CURRENT_TIMESTAMP WHERE id=%d AND status='waiting_test'", [(int)$attempt['admissionId']]));
            }
            return ['ok' => true];
        }
        return self::deny('Phương thức không được hỗ trợ.', 405);
    }
}