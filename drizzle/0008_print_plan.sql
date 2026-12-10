CREATE TABLE `build_plate_plans` (
	`build_id` text NOT NULL,
	`plate_sig` text NOT NULL,
	`plate_number` integer NOT NULL,
	`printer_id` text NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`updated_by` text,
	`updated_at` integer,
	PRIMARY KEY(`build_id`, `plate_sig`, `plate_number`),
	FOREIGN KEY (`build_id`) REFERENCES `builds`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`printer_id`) REFERENCES `printers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `build_plate_printer_figures` (
	`build_id` text NOT NULL,
	`printer_id` text NOT NULL,
	`plate_sig` text NOT NULL,
	`plate_number` integer NOT NULL,
	`est_seconds` integer,
	`grams` real,
	`filament_grams` text DEFAULT '{}' NOT NULL,
	`source` text NOT NULL,
	`file_name` text,
	`updated_at` integer,
	PRIMARY KEY(`build_id`, `printer_id`, `plate_sig`, `plate_number`),
	FOREIGN KEY (`build_id`) REFERENCES `builds`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`printer_id`) REFERENCES `printers`(`id`) ON UPDATE no action ON DELETE cascade
);
