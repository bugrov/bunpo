CREATE TYPE "public"."review_mode" AS ENUM('lesson', 'review', 'manual');--> statement-breakpoint
CREATE TABLE "review_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"grammar_id" text NOT NULL,
	"generation" integer NOT NULL,
	"mode" "review_mode" NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"attempt" jsonb,
	"rule_viewed" boolean DEFAULT false NOT NULL,
	"last_answer" jsonb,
	"result" jsonb,
	"fsrs_rating" text,
	"due_before" timestamp with time zone,
	"due_after" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "review_state" (
	"user_id" uuid NOT NULL,
	"grammar_id" text NOT NULL,
	"theory_completed_at" timestamp with time zone,
	"passed_at" timestamp with time zone,
	"generation" integer DEFAULT 0 NOT NULL,
	"review_revision" integer DEFAULT 0 NOT NULL,
	"card" jsonb,
	"due_at" timestamp with time zone,
	CONSTRAINT "review_state_user_id_grammar_id_pk" PRIMARY KEY("user_id","grammar_id")
);
--> statement-breakpoint
ALTER TABLE "review_log" ADD CONSTRAINT "review_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_state" ADD CONSTRAINT "review_state_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_log_user_topic_idx" ON "review_log" USING btree ("user_id","grammar_id");--> statement-breakpoint
CREATE UNIQUE INDEX "review_log_active_unique" ON "review_log" USING btree ("user_id","grammar_id","mode") WHERE "review_log"."completed_at" is null;--> statement-breakpoint
CREATE INDEX "review_state_due_idx" ON "review_state" USING btree ("user_id","due_at","grammar_id") WHERE "review_state"."due_at" is not null;