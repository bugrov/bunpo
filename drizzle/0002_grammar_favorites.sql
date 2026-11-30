CREATE TABLE "grammar_favorites" (
	"user_id" uuid NOT NULL,
	"grammar_id" text NOT NULL,
	CONSTRAINT "grammar_favorites_user_id_grammar_id_pk" PRIMARY KEY("user_id","grammar_id")
);
--> statement-breakpoint
ALTER TABLE "grammar_favorites" ADD CONSTRAINT "grammar_favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;