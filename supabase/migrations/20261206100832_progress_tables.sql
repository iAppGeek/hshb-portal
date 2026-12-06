CREATE TABLE "behaviour_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "behaviour_categories_name_key" UNIQUE("name"),
	CONSTRAINT "behaviour_categories_kind_check" CHECK ("behaviour_categories"."kind" = ANY (ARRAY['positive'::text, 'negative'::text]))
);
--> statement-breakpoint
ALTER TABLE "behaviour_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "behaviour_points" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"class_id" uuid NOT NULL,
	"occurred_on" date NOT NULL,
	"category_id" uuid NOT NULL,
	"value" smallint NOT NULL,
	"note" text,
	"source" text DEFAULT 'portal' NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "behaviour_points_source_check" CHECK ("behaviour_points"."source" = ANY (ARRAY['portal'::text, 'classdojo'::text])),
	CONSTRAINT "behaviour_points_value_check" CHECK ("behaviour_points"."value" <> 0 AND ("behaviour_points"."source" <> 'portal' OR "behaviour_points"."value" = ANY (ARRAY[-1, 1])))
);
--> statement-breakpoint
ALTER TABLE "behaviour_points" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "progress_skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "progress_skills_name_key" UNIQUE("name"),
	CONSTRAINT "progress_skills_kind_check" CHECK ("progress_skills"."kind" = ANY (ARRAY['attainment'::text, 'effort'::text]))
);
--> statement-breakpoint
ALTER TABLE "progress_skills" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "skill_grades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"class_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"assessed_on" date NOT NULL,
	"scale" text NOT NULL,
	"grade" smallint NOT NULL,
	"comment" text,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skill_grades_grade_check" CHECK (("skill_grades"."scale" = 'expectations' AND "skill_grades"."grade" BETWEEN 1 AND 3) OR ("skill_grades"."scale" = 'gcse' AND "skill_grades"."grade" BETWEEN 1 AND 9) OR ("skill_grades"."scale" = 'a_level' AND "skill_grades"."grade" BETWEEN 0 AND 6))
);
--> statement-breakpoint
ALTER TABLE "skill_grades" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "student_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"class_id" uuid NOT NULL,
	"noted_on" date NOT NULL,
	"kind" text NOT NULL,
	"body" text NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_notes_kind_check" CHECK ("student_notes"."kind" = ANY (ARRAY['achievement'::text, 'concern'::text, 'general'::text, 'handover'::text]))
);
--> statement-breakpoint
ALTER TABLE "student_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "behaviour_categories" ADD CONSTRAINT "behaviour_categories_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "behaviour_categories" ADD CONSTRAINT "behaviour_categories_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "behaviour_points" ADD CONSTRAINT "behaviour_points_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "behaviour_points" ADD CONSTRAINT "behaviour_points_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "behaviour_points" ADD CONSTRAINT "behaviour_points_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."behaviour_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "behaviour_points" ADD CONSTRAINT "behaviour_points_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "behaviour_points" ADD CONSTRAINT "behaviour_points_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_skills" ADD CONSTRAINT "progress_skills_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_skills" ADD CONSTRAINT "progress_skills_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_grades" ADD CONSTRAINT "skill_grades_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_grades" ADD CONSTRAINT "skill_grades_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_grades" ADD CONSTRAINT "skill_grades_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "public"."progress_skills"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_grades" ADD CONSTRAINT "skill_grades_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_grades" ADD CONSTRAINT "skill_grades_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_notes" ADD CONSTRAINT "student_notes_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_notes" ADD CONSTRAINT "student_notes_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_notes" ADD CONSTRAINT "student_notes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_notes" ADD CONSTRAINT "student_notes_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "behaviour_points_class_id_occurred_on_idx" ON "behaviour_points" USING btree ("class_id","occurred_on");--> statement-breakpoint
CREATE INDEX "behaviour_points_student_id_occurred_on_idx" ON "behaviour_points" USING btree ("student_id","occurred_on");--> statement-breakpoint
CREATE INDEX "behaviour_points_category_id_idx" ON "behaviour_points" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "skill_grades_student_skill_assessed_on_idx" ON "skill_grades" USING btree ("student_id","skill_id","assessed_on" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "skill_grades_class_id_assessed_on_idx" ON "skill_grades" USING btree ("class_id","assessed_on");--> statement-breakpoint
CREATE INDEX "skill_grades_skill_id_idx" ON "skill_grades" USING btree ("skill_id");--> statement-breakpoint
CREATE INDEX "student_notes_student_id_noted_on_idx" ON "student_notes" USING btree ("student_id","noted_on");--> statement-breakpoint
CREATE INDEX "student_notes_class_id_noted_on_idx" ON "student_notes" USING btree ("class_id","noted_on");--> statement-breakpoint
CREATE INDEX "idx_audit_log_entity_entity_id" ON "audit_log" USING btree ("entity","entity_id");