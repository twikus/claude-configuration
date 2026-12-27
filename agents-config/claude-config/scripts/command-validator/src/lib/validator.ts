import type { ValidationResult } from "./types";

const DANGEROUS_COMMANDS = [
	"sudo",
	"su",
	"chmod",
	"chown",
	"dd",
	"mkfs",
	"fdisk",
];

export class CommandValidator {
	validate(command: string, _toolName = "Unknown"): ValidationResult {
		const result: ValidationResult = {
			isValid: true,
			severity: "LOW",
			violations: [],
			sanitizedCommand: command,
			action: "allow",
		};

		if (!command || typeof command !== "string") {
			result.isValid = false;
			result.violations.push("Invalid command format");
			result.action = "deny";
			return result;
		}

		// Other dangerous commands → ASK (ask for permission)
		const dangerousCmd = this.containsDangerousCommand(command);
		if (dangerousCmd) {
			result.isValid = false;
			result.severity = "HIGH";
			result.violations.push(`Potentially dangerous command: ${dangerousCmd}`);
			result.action = "ask";
			return result;
		}

		return result;
	}

	containsDangerousCommand(command: string): string | null {
		const normalizedCmd = command.trim().toLowerCase();
		const parts = normalizedCmd.split(/\s+/);
		const mainCommand = parts[0].split("/").pop() || "";

		if (DANGEROUS_COMMANDS.includes(mainCommand)) {
			return mainCommand;
		}

		// Check in chained commands
		for (const dangerous of DANGEROUS_COMMANDS) {
			const pattern = new RegExp(`\\b${dangerous}\\b`, "i");
			if (pattern.test(command)) {
				return dangerous;
			}
		}

		return null;
	}
}
