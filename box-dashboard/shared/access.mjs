// Roles come from the verified account's server-managed app metadata.
export function canManageBoxes(user, ownerEmail) {
  const manager = user?.email_confirmed_at && user?.app_metadata?.box_operations === true;
  const owner = !!ownerEmail && user?.email?.toLowerCase() === ownerEmail.toLowerCase() && user?.app_metadata?.circle_role === 'admin';
  return Boolean(manager || owner);
}
