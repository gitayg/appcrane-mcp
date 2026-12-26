// MCP tool annotations (title, readOnlyHint, destructiveHint, openWorldHint) for
// the bundled catalogue. Clients use them to decide when to ask a person first,
// so anything not known to be harmless is reported as destructive.

// Read-only on the platform, but it prints a secret: never auto-approve it.
const SENSITIVE_READS = new Set(['appcrane_reveal_secret']);

// Write tools that only add something: no running release, setting, file or
// access is replaced or removed. Every other write tool is marked destructive.
export const ADDITIVE_TOOLS = new Set([
  'appcrane_adopt_app',
  'appcrane_append_app_context',
  'appcrane_create_app',
  'appcrane_create_app_role',
  'appcrane_create_managed_app',
  'appcrane_create_preview',
  'appcrane_crew_register',
  'appcrane_crew_reply',
  'appcrane_crew_send',
  'appcrane_provision_database',
  'appcrane_reply_comment',
  'appcrane_request_capability',
  'appcrane_run_backup_now',
  'appcrane_scan_app',
  'appcrane_stage_assemble',
  'appcrane_stage_chunk',
  'appcrane_stage_from_url',
  'appcrane_stage_upload_url',
  'appcrane_submit_feedback',
]);

// Tools that reach something other than the AppCrane server itself.
const OPEN_WORLD = new Set(['appcrane_adopt_app', 'appcrane_stage_from_url', 'appcrane_scan_app']);

export function hintsFor({ name, readOnly }) {
  const words = name.replace(/^appcrane_/, '').split('_').join(' ');
  const readOnlyHint = Boolean(readOnly) && !SENSITIVE_READS.has(name);
  return {
    title: `AppCrane: ${words}`,
    readOnlyHint,
    destructiveHint: !readOnlyHint && !readOnly && !ADDITIVE_TOOLS.has(name),
    openWorldHint: OPEN_WORLD.has(name),
  };
}
