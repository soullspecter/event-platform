"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.users = exports.userConsents = exports.scheduleItems = exports.scheduleItemNames = exports.roles = exports.registrations = exports.questions = exports.questionnaires = exports.questionnaireSubmissions = exports.questionOptions = exports.pushSubscriptions = exports.programs = exports.programSelections = exports.programSchedule = exports.moderatorInvitations = exports.locations = exports.locationPlaces = exports.events = exports.eventTypes = exports.eventModerators = exports.consentDocuments = exports.commonScheduleItems = exports.commonScheduleItemNames = exports.certificates = exports.certificateTemplates = exports.certificateTemplateFields = exports.certificateFontLibrary = exports.answers = exports.answerOptions = void 0;
const pg_core_1 = require("drizzle-orm/pg-core");
const drizzle_orm_1 = require("drizzle-orm");
exports.answerOptions = (0, pg_core_1.pgTable)('answer_options', {
    answerId: (0, pg_core_1.integer)('answer_id').notNull(),
    optionId: (0, pg_core_1.integer)('option_id').notNull(),
}, (table) => [
    (0, pg_core_1.primaryKey)({ columns: [table.answerId, table.optionId] }),
]);
exports.answers = (0, pg_core_1.pgTable)('answers', {
    answerId: (0, pg_core_1.integer)('answer_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    submissionId: (0, pg_core_1.integer)('submission_id').notNull(),
    questionId: (0, pg_core_1.integer)('question_id').notNull(),
    textValue: (0, pg_core_1.text)('text_value'),
}, (table) => [
    (0, pg_core_1.unique)('uq_answers_submission_question').on(table.submissionId, table.questionId),
    (0, pg_core_1.index)('idx_answers_question').on(table.questionId),
]);
exports.certificateFontLibrary = (0, pg_core_1.pgTable)('certificate_font_library', {
    fontId: (0, pg_core_1.integer)('font_id').default((0, drizzle_orm_1.sql) `nextval('public.certificate_font_library_font_id_seq'::regclass)`).notNull().primaryKey(),
    family: (0, pg_core_1.varchar)('family', { length: 100 }).notNull(),
    style: (0, pg_core_1.varchar)('style', { length: 30 }).default("normal").notNull(),
    displayName: (0, pg_core_1.varchar)('display_name', { length: 150 }).notNull(),
    storagePath: (0, pg_core_1.text)('storage_path').notNull(),
    isBuiltin: (0, pg_core_1.boolean)('is_builtin').default(true).notNull(),
    isActive: (0, pg_core_1.boolean)('is_active').default(true).notNull(),
}, (table) => [
    (0, pg_core_1.unique)('uq_certificate_font_family_style').on(table.family, table.style),
    (0, pg_core_1.index)('idx_certificate_font_active').on(table.isActive),
]);
exports.certificateTemplateFields = (0, pg_core_1.pgTable)('certificate_template_fields', {
    fieldId: (0, pg_core_1.integer)('field_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    templateId: (0, pg_core_1.integer)('template_id').notNull(),
    x: (0, pg_core_1.numeric)('x', { precision: 10, scale: 2 }).notNull(),
    y: (0, pg_core_1.numeric)('y', { precision: 10, scale: 2 }).notNull(),
    unit: (0, pg_core_1.varchar)('unit', { length: 10 }).default("percent").notNull(),
    textTemplate: (0, pg_core_1.text)('text_template').default((0, drizzle_orm_1.sql) `E'{last_name}\n{first_name}\n{middle_name}'`).notNull(),
    fontName: (0, pg_core_1.varchar)('font_name', { length: 100 }).default("Arial").notNull(),
    fontSize: (0, pg_core_1.numeric)('font_size', { precision: 5, scale: 2 }).default(14).notNull(),
    fontStyle: (0, pg_core_1.varchar)('font_style', { length: 30 }).default("normal").notNull(),
    fontColor: (0, pg_core_1.varchar)('font_color', { length: 7 }).default("#000000").notNull(),
    maxWidth: (0, pg_core_1.numeric)('max_width', { precision: 10, scale: 2 }),
    lineWrap: (0, pg_core_1.boolean)('line_wrap').default(false).notNull(),
    lineHeight: (0, pg_core_1.numeric)('line_height', { precision: 5, scale: 2 }).default(1.2).notNull(),
    fieldHeight: (0, pg_core_1.numeric)('field_height', { precision: 10, scale: 2 }),
    textAlign: (0, pg_core_1.varchar)('text_align', { length: 10 }).default("center").notNull(),
    fontFilePath: (0, pg_core_1.text)('font_file_path'),
    autoFit: (0, pg_core_1.boolean)('auto_fit').default(false).notNull(),
    minFontSize: (0, pg_core_1.numeric)('min_font_size', { precision: 5, scale: 2 }),
    maxFontSize: (0, pg_core_1.numeric)('max_font_size', { precision: 5, scale: 2 }),
}, (table) => [
    (0, pg_core_1.index)('idx_certificate_template_fields_template').on(table.templateId),
]);
exports.certificateTemplates = (0, pg_core_1.pgTable)('certificate_templates', {
    templateId: (0, pg_core_1.integer)('template_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    eventId: (0, pg_core_1.integer)('event_id').notNull(),
    kind: (0, pg_core_1.varchar)('kind', { length: 30 }).default("participant").notNull(),
    name: (0, pg_core_1.varchar)('name', { length: 255 }).notNull(),
    pdfFilePath: (0, pg_core_1.text)('pdf_file_path').notNull(),
    pageWidth: (0, pg_core_1.numeric)('page_width', { precision: 10, scale: 2 }).default(210).notNull(),
    pageHeight: (0, pg_core_1.numeric)('page_height', { precision: 10, scale: 2 }).default(297).notNull(),
    previewPath: (0, pg_core_1.text)('preview_path'),
    issuanceStartsAt: (0, pg_core_1.timestamp)('issuance_starts_at', { withTimezone: true, mode: 'date' }),
}, (table) => [
    (0, pg_core_1.unique)('uq_certificate_templates_event_template').on(table.eventId, table.templateId),
    (0, pg_core_1.index)('idx_certificate_templates_event').on(table.eventId),
    (0, pg_core_1.index)('idx_certificate_templates_kind').on(table.kind),
]);
exports.certificates = (0, pg_core_1.pgTable)('certificates', {
    certificateId: (0, pg_core_1.integer)('certificate_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    eventId: (0, pg_core_1.integer)('event_id').notNull(),
    userId: (0, pg_core_1.integer)('user_id').notNull(),
    templateId: (0, pg_core_1.integer)('template_id').notNull(),
    filePath: (0, pg_core_1.text)('file_path'),
    status: (0, pg_core_1.varchar)('status', { length: 20 }).default("pending").notNull(),
}, (table) => [
    (0, pg_core_1.unique)('uq_certificates_user_template').on(table.userId, table.templateId),
    (0, pg_core_1.index)('idx_certificates_event_user').on(table.eventId, table.userId),
    (0, pg_core_1.index)('idx_certificates_template').on(table.templateId),
]);
exports.commonScheduleItemNames = (0, pg_core_1.pgTable)('common_schedule_item_names', {
    commonScheduleItemNameId: (0, pg_core_1.integer)('common_schedule_item_name_id').default((0, drizzle_orm_1.sql) `nextval('public.common_schedule_item_names_common_schedule_item_name_id_seq'::regclass)`).notNull().primaryKey(),
    commonItemId: (0, pg_core_1.integer)('common_item_id').notNull(),
    name: (0, pg_core_1.text)('name').notNull(),
}, (table) => [
    (0, pg_core_1.index)('idx_common_schedule_item_names_common_item_id').on(table.commonItemId),
]);
exports.commonScheduleItems = (0, pg_core_1.pgTable)('common_schedule_items', {
    commonItemId: (0, pg_core_1.integer)('common_item_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    eventId: (0, pg_core_1.integer)('event_id').notNull(),
    locationPlaceId: (0, pg_core_1.integer)('location_place_id'),
    itemDate: (0, pg_core_1.date)('item_date', { mode: 'string' }),
    startTime: (0, pg_core_1.time)('start_time', { withTimezone: false }),
    endTime: (0, pg_core_1.time)('end_time', { withTimezone: false }),
}, (table) => [
    (0, pg_core_1.index)('idx_common_schedule_event_date').on(table.eventId, table.itemDate, table.startTime),
]);
exports.consentDocuments = (0, pg_core_1.pgTable)('consent_documents', {
    documentId: (0, pg_core_1.integer)('document_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    name: (0, pg_core_1.varchar)('name', { length: 255 }).notNull(),
    version: (0, pg_core_1.varchar)('version', { length: 30 }).notNull(),
    content: (0, pg_core_1.text)('content').notNull(),
    publishedAt: (0, pg_core_1.timestamp)('published_at', { withTimezone: true, mode: 'date' }),
}, (table) => [
    (0, pg_core_1.unique)('consent_documents_name_version_key').on(table.name, table.version),
]);
exports.eventModerators = (0, pg_core_1.pgTable)('event_moderators', {
    eventId: (0, pg_core_1.integer)('event_id').notNull(),
    userId: (0, pg_core_1.integer)('user_id').notNull(),
}, (table) => [
    (0, pg_core_1.primaryKey)({ columns: [table.eventId, table.userId] }),
    (0, pg_core_1.index)('idx_event_moderators_user').on(table.userId),
]);
exports.eventTypes = (0, pg_core_1.pgTable)('event_types', {
    eventTypeId: (0, pg_core_1.integer)('event_type_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    name: (0, pg_core_1.varchar)('name', { length: 255 }).notNull(),
}, (table) => [
    (0, pg_core_1.unique)('event_types_name_key').on(table.name),
]);
exports.events = (0, pg_core_1.pgTable)('events', {
    eventId: (0, pg_core_1.integer)('event_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    title: (0, pg_core_1.varchar)('title', { length: 255 }),
    description: (0, pg_core_1.text)('description'),
    startDate: (0, pg_core_1.date)('start_date', { mode: 'string' }),
    endDate: (0, pg_core_1.date)('end_date', { mode: 'string' }),
    createdBy: (0, pg_core_1.integer)('created_by').notNull(),
    status: (0, pg_core_1.varchar)('status', { length: 20 }).default("draft").notNull(),
    eventTypeId: (0, pg_core_1.integer)('event_type_id'),
});
exports.locationPlaces = (0, pg_core_1.pgTable)('location_places', {
    locationPlaceId: (0, pg_core_1.integer)('location_place_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    locationId: (0, pg_core_1.integer)('location_id').notNull(),
    place: (0, pg_core_1.text)('place'),
}, (table) => [
    (0, pg_core_1.index)('idx_location_places_location').on(table.locationId),
]);
exports.locations = (0, pg_core_1.pgTable)('locations', {
    locationId: (0, pg_core_1.integer)('location_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    name: (0, pg_core_1.varchar)('name', { length: 255 }),
    address: (0, pg_core_1.text)('address'),
}, (table) => [
    (0, pg_core_1.index)('idx_locations_name').on(table.name),
]);
exports.moderatorInvitations = (0, pg_core_1.pgTable)('moderator_invitations', {
    id: (0, pg_core_1.uuid)('id').defaultRandom().notNull().primaryKey(),
    tokenHash: (0, pg_core_1.varchar)('token_hash', { length: 64 }).notNull(),
    createdBy: (0, pg_core_1.integer)('created_by').notNull(),
    expiresAt: (0, pg_core_1.timestamp)('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    usedAt: (0, pg_core_1.timestamp)('used_at', { withTimezone: true, mode: 'date' }),
    revokedAt: (0, pg_core_1.timestamp)('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: (0, pg_core_1.timestamp)('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    eventId: (0, pg_core_1.integer)('event_id'),
}, (table) => [
    (0, pg_core_1.unique)('moderator_invitations_token_hash_key').on(table.tokenHash),
    (0, pg_core_1.index)('idx_moderator_invitations_expires_at').on(table.expiresAt),
]);
exports.programSchedule = (0, pg_core_1.pgTable)('program_schedule', {
    programId: (0, pg_core_1.integer)('program_id').notNull(),
    scheduleItemId: (0, pg_core_1.integer)('schedule_item_id').notNull(),
}, (table) => [
    (0, pg_core_1.primaryKey)({ columns: [table.programId, table.scheduleItemId] }),
    (0, pg_core_1.index)('idx_program_schedule_slot').on(table.scheduleItemId),
]);
exports.programSelections = (0, pg_core_1.pgTable)('program_selections', {
    registrationId: (0, pg_core_1.integer)('registration_id').notNull(),
    scheduleItemId: (0, pg_core_1.integer)('schedule_item_id').notNull(),
}, (table) => [
    (0, pg_core_1.primaryKey)({ columns: [table.registrationId, table.scheduleItemId] }),
    (0, pg_core_1.index)('idx_program_selections_schedule').on(table.scheduleItemId),
]);
exports.programs = (0, pg_core_1.pgTable)('programs', {
    programId: (0, pg_core_1.integer)('program_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    eventId: (0, pg_core_1.integer)('event_id').notNull(),
    name: (0, pg_core_1.varchar)('name', { length: 255 }),
    description: (0, pg_core_1.text)('description'),
}, (table) => [
    (0, pg_core_1.index)('idx_programs_event').on(table.eventId),
]);
exports.pushSubscriptions = (0, pg_core_1.pgTable)('push_subscriptions', {
    subscriptionId: (0, pg_core_1.integer)('subscription_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    userId: (0, pg_core_1.integer)('user_id').notNull(),
    endpoint: (0, pg_core_1.text)('endpoint').notNull(),
    p256dh: (0, pg_core_1.text)('p256dh').notNull(),
    auth: (0, pg_core_1.text)('auth').notNull(),
}, (table) => [
    (0, pg_core_1.unique)('push_subscriptions_endpoint_key').on(table.endpoint),
    (0, pg_core_1.index)('idx_push_subscriptions_user').on(table.userId),
]);
exports.questionOptions = (0, pg_core_1.pgTable)('question_options', {
    optionId: (0, pg_core_1.integer)('option_id').generatedByDefaultAsIdentity().notNull().primaryKey(),
    questionId: (0, pg_core_1.integer)('question_id').notNull(),
    optionText: (0, pg_core_1.varchar)('option_text', { length: 500 }).notNull(),
    sortOrder: (0, pg_core_1.integer)('sort_order').default(0).notNull(),
}, (table) => [
    (0, pg_core_1.index)('idx_question_options_question').on(table.questionId),
]);
exports.questionnaireSubmissions = (0, pg_core_1.pgTable)('questionnaire_submissions', {
    submissionId: (0, pg_core_1.integer)('submission_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    questionnaireId: (0, pg_core_1.integer)('questionnaire_id').notNull(),
    userId: (0, pg_core_1.integer)('user_id').notNull(),
}, (table) => [
    (0, pg_core_1.unique)('uq_submissions_questionnaire_user').on(table.questionnaireId, table.userId),
    (0, pg_core_1.index)('idx_submissions_user').on(table.userId),
]);
exports.questionnaires = (0, pg_core_1.pgTable)('questionnaires', {
    questionnaireId: (0, pg_core_1.integer)('questionnaire_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    eventId: (0, pg_core_1.integer)('event_id').notNull(),
    title: (0, pg_core_1.varchar)('title', { length: 255 }).default("Новая анкета").notNull(),
    availableFrom: (0, pg_core_1.timestamp)('available_from', { withTimezone: true, mode: 'date' }),
    availableUntil: (0, pg_core_1.timestamp)('available_until', { withTimezone: true, mode: 'date' }),
    isPublished: (0, pg_core_1.boolean)('is_published').default(false).notNull(),
    description: (0, pg_core_1.text)('description'),
}, (table) => [
    (0, pg_core_1.index)('idx_questionnaires_event').on(table.eventId),
]);
exports.questions = (0, pg_core_1.pgTable)('questions', {
    questionId: (0, pg_core_1.integer)('question_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    questionnaireId: (0, pg_core_1.integer)('questionnaire_id').notNull(),
    type: (0, pg_core_1.varchar)('type', { length: 30 }).default("short_text").notNull(),
    text: (0, pg_core_1.text)('text').notNull(),
    isRequired: (0, pg_core_1.boolean)('is_required').default(false).notNull(),
    sortOrder: (0, pg_core_1.integer)('sort_order').default(0).notNull(),
}, (table) => [
    (0, pg_core_1.index)('idx_questions_questionnaire_order').on(table.questionnaireId, table.sortOrder),
]);
exports.registrations = (0, pg_core_1.pgTable)('registrations', {
    registrationId: (0, pg_core_1.integer)('registration_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    userId: (0, pg_core_1.integer)('user_id').notNull(),
    eventId: (0, pg_core_1.integer)('event_id').notNull(),
    registeredAt: (0, pg_core_1.timestamp)('registered_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    attendanceStatus: (0, pg_core_1.varchar)('attendance_status', { length: 20 }).default("pending").notNull(),
    attendanceMarkedAt: (0, pg_core_1.timestamp)('attendance_marked_at', { withTimezone: true, mode: 'date' }),
    attendanceMarkedBy: (0, pg_core_1.integer)('attendance_marked_by'),
}, (table) => [
    (0, pg_core_1.unique)('uq_registrations_user_event').on(table.userId, table.eventId),
    (0, pg_core_1.index)('idx_registrations_event').on(table.eventId),
    (0, pg_core_1.index)('idx_registrations_event_attendance').on(table.eventId, table.attendanceStatus),
]);
exports.roles = (0, pg_core_1.pgTable)('roles', {
    roleId: (0, pg_core_1.smallint)('role_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    roleName: (0, pg_core_1.varchar)('role_name', { length: 100 }).notNull(),
}, (table) => [
    (0, pg_core_1.unique)('roles_role_name_key').on(table.roleName),
]);
exports.scheduleItemNames = (0, pg_core_1.pgTable)('schedule_item_names', {
    scheduleItemNameId: (0, pg_core_1.integer)('schedule_item_name_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    scheduleItemId: (0, pg_core_1.integer)('schedule_item_id').notNull(),
    name: (0, pg_core_1.varchar)('name', { length: 255 }).notNull(),
}, (table) => [
    (0, pg_core_1.index)('idx_schedule_item_names_schedule').on(table.scheduleItemId),
]);
exports.scheduleItems = (0, pg_core_1.pgTable)('schedule_items', {
    scheduleItemId: (0, pg_core_1.integer)('schedule_item_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    locationPlaceId: (0, pg_core_1.integer)('location_place_id'),
    itemDate: (0, pg_core_1.date)('item_date', { mode: 'string' }),
    startTime: (0, pg_core_1.time)('start_time', { withTimezone: false }),
    endTime: (0, pg_core_1.time)('end_time', { withTimezone: false }),
    name: (0, pg_core_1.varchar)('name', { length: 255 }),
});
exports.userConsents = (0, pg_core_1.pgTable)('user_consents', {
    consentId: (0, pg_core_1.integer)('consent_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    userId: (0, pg_core_1.integer)('user_id').notNull(),
    documentId: (0, pg_core_1.integer)('document_id').notNull(),
    acceptedAt: (0, pg_core_1.timestamp)('accepted_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    revokedAt: (0, pg_core_1.timestamp)('revoked_at', { withTimezone: true, mode: 'date' }),
}, (table) => [
    (0, pg_core_1.uniqueIndex)('uq_user_active_consent').on(table.userId, table.documentId).where((0, drizzle_orm_1.sql) `revoked_at IS NULL`),
]);
exports.users = (0, pg_core_1.pgTable)('users', {
    userId: (0, pg_core_1.integer)('user_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    email: (0, pg_core_1.varchar)('email', { length: 255 }).notNull(),
    passwordHash: (0, pg_core_1.varchar)('password_hash', { length: 255 }).notNull(),
    firstName: (0, pg_core_1.varchar)('first_name', { length: 100 }).notNull(),
    lastName: (0, pg_core_1.varchar)('last_name', { length: 100 }).notNull(),
    middleName: (0, pg_core_1.varchar)('middle_name', { length: 100 }),
    birthDate: (0, pg_core_1.date)('birth_date', { mode: 'string' }).notNull(),
    roleId: (0, pg_core_1.smallint)('role_id').notNull(),
}, (table) => [
    (0, pg_core_1.unique)('users_email_key').on(table.email),
    (0, pg_core_1.index)('idx_users_names').on(table.lastName, table.firstName),
    (0, pg_core_1.index)('idx_users_role').on(table.roleId),
]);
//# sourceMappingURL=index.js.map