import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Container,
  Group,
  List,
  Modal,
  Checkbox,
  Paper,
  PasswordInput,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconAlertTriangle, IconKey, IconRefresh, IconTrash, IconUsers } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { adminApi, type MemberType, type User } from "../auth/api";

type TemplateOption = { key: string; label: string };

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/**
 * Bidders: which team member they work under (they generate from that member's base resume).
 * Team members: whether their base resume is uploaded, and how many bidders they have.
 */
function TeamSetupCell({
  member,
  teamMembers,
  bidderCount,
  disabled,
  onUpdated,
}: {
  member: User;
  teamMembers: User[];
  bidderCount: number;
  disabled: boolean;
  onUpdated: (u: User) => void;
}) {
  if (member.role === "owner") {
    return (
      <Text size="sm" c="dimmed">
        —
      </Text>
    );
  }

  if (member.member_type === "bidder") {
    return (
      <Select
        size="xs"
        w={210}
        placeholder="Assign a team member"
        clearable
        searchable
        disabled={disabled}
        value={member.assigned_team_member_id}
        error={member.assigned_team_member_id ? undefined : "Not assigned — can't generate resumes"}
        data={teamMembers.map((t) => ({
          value: t.id,
          label: `${t.name || t.email}${t.has_base_resume ? "" : " (no base resume)"}`,
        }))}
        onChange={(teamMemberId) => {
          adminApi
            .setAssignment(member.id, teamMemberId)
            .then(onUpdated)
            .catch((e: unknown) =>
              notifications.show({
                title: "Update failed",
                message: e instanceof Error ? e.message : "Try again.",
                color: "red",
              }),
            );
        }}
      />
    );
  }

  return (
    <Stack gap={4}>
      <Badge color={member.has_base_resume ? "teal" : "yellow"} variant="light" size="sm" w="fit-content">
        {member.has_base_resume ? "Base resume uploaded" : "No base resume yet"}
      </Badge>
      <Text size="xs" c="dimmed">
        {bidderCount ? `${bidderCount} bidder${bidderCount === 1 ? "" : "s"} assigned` : "No bidders assigned"}
      </Text>
    </Stack>
  );
}

export default function MembersPage() {
  const [members, setMembers] = useState<User[]>([]);
  const [templateOptions, setTemplateOptions] = useState<TemplateOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<User | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [removeBusy, setRemoveBusy] = useState(false);
  const [pwMember, setPwMember] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [signOutEverywhere, setSignOutEverywhere] = useState(true);
  const [pwBusy, setPwBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [memberData, templates] = await Promise.all([adminApi.listMembers(), adminApi.listTemplates()]);
      setMembers(memberData);
      setTemplateOptions(templates.map((t) => ({ key: t.key, label: t.label })));
    } catch (e) {
      notifications.show({
        title: "Could not load members",
        message: e instanceof Error ? e.message : "Try again.",
        color: "red",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectData = useMemo(
    () => [{ value: "", label: "No template" }, ...templateOptions.map((t) => ({ value: t.key, label: t.label }))],
    [templateOptions],
  );

  const teamMembers = useMemo(
    () => members.filter((m) => m.role !== "owner" && m.member_type === "team_member"),
    [members],
  );

  const toggleAccess = async (member: User, hasAccess: boolean) => {
    if (member.role === "owner") return;
    setUpdatingId(member.id);
    try {
      const updated = await adminApi.setMemberAccess(member.id, hasAccess);
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      notifications.show({
        title: hasAccess ? "Access granted" : "Access revoked",
        message: `${member.email} can ${hasAccess ? "now" : "no longer"} use the resume builder.`,
        color: "teal",
      });
    } catch (e) {
      notifications.show({
        title: "Update failed",
        message: e instanceof Error ? e.message : "Try again.",
        color: "red",
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const togglePermission = async (member: User, allowed: boolean) => {
    if (member.role === "owner") return;
    setUpdatingId(member.id);
    try {
      const updated = await adminApi.setMemberPermissions(member.id, allowed);
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      notifications.show({
        title: allowed ? "Team tracker access granted" : "Team tracker access removed",
        message: allowed
          ? `${member.email} can now see, add, edit and delete every member's tracked applications.`
          : `${member.email} can only see their own applications again.`,
        color: "teal",
      });
    } catch (e) {
      notifications.show({
        title: "Update failed",
        message: e instanceof Error ? e.message : "Try again.",
        color: "red",
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const toggleAutofill = async (member: User, enabled: boolean) => {
    if (member.role === "owner") return;
    setUpdatingId(member.id);
    try {
      const updated = await adminApi.setAutofill(member.id, enabled);
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      notifications.show({
        title: enabled ? "Auto-fill on" : "Auto-fill off",
        message: `${member.email} ${enabled ? "can now" : "can no longer"} use Auto-fill in the extension.`,
        color: "teal",
      });
    } catch (e) {
      notifications.show({
        title: "Update failed",
        message: e instanceof Error ? e.message : "Try again.",
        color: "red",
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const toggleQuestions = async (member: User, enabled: boolean) => {
    if (member.role === "owner") return;
    setUpdatingId(member.id);
    try {
      const updated = await adminApi.setApplicationQuestions(member.id, enabled);
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      notifications.show({
        title: enabled ? "Application questions on" : "Application questions off",
        message: `${member.email} ${enabled ? "can now" : "can no longer"} use the Application questions tab.`,
        color: "teal",
      });
    } catch (e) {
      notifications.show({
        title: "Update failed",
        message: e instanceof Error ? e.message : "Try again.",
        color: "red",
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const changeType = async (member: User, memberType: MemberType) => {
    if (member.role === "owner" || member.member_type === memberType) return;
    setUpdatingId(member.id);
    try {
      await adminApi.setMemberType(member.id, memberType);
      // Changing type can unassign bidders on other rows, so reload everyone.
      await load();
      notifications.show({
        title: memberType === "bidder" ? "Marked as bidder" : "Marked as team member",
        message:
          memberType === "bidder"
            ? `${member.email}'s applications are now visible to members with Team tracker access.`
            : `${member.email}'s applications are now hidden from members with Team tracker access.`,
        color: "teal",
      });
    } catch (e) {
      notifications.show({
        title: "Update failed",
        message: e instanceof Error ? e.message : "Try again.",
        color: "red",
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const openPassword = (member: User) => {
    setNewPassword("");
    setConfirmPassword("");
    setSignOutEverywhere(true);
    setPwMember(member);
  };

  const pwError =
    newPassword.length > 0 && newPassword.length < 8
      ? "At least 8 characters"
      : newPassword.length > 128
        ? "At most 128 characters"
        : null;
  const confirmError = confirmPassword.length > 0 && confirmPassword !== newPassword ? "Passwords don't match" : null;
  const canSavePassword = newPassword.length >= 8 && newPassword.length <= 128 && confirmPassword === newPassword;

  const savePassword = async () => {
    if (!pwMember || !canSavePassword) return;
    setPwBusy(true);
    try {
      const r = await adminApi.setMemberPassword(pwMember.id, newPassword, signOutEverywhere);
      notifications.show({ title: "Password set", message: r.message, color: "teal" });
      setPwMember(null);
    } catch (e) {
      notifications.show({
        title: "Could not set password",
        message: e instanceof Error ? e.message : "Try again.",
        color: "red",
      });
    } finally {
      setPwBusy(false);
    }
  };

  const openRemove = (member: User) => {
    setConfirmText("");
    setRemoving(member);
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      const r = await adminApi.removeMember(removing.id);
      setMembers((prev) => prev.filter((m) => m.id !== removing.id));
      notifications.show({
        title: "Member removed",
        message: `${r.email} was removed with ${r.applications_deleted} tracked application${
          r.applications_deleted === 1 ? "" : "s"
        } and ${r.files_deleted} stored file${r.files_deleted === 1 ? "" : "s"}.`,
        color: "teal",
      });
      setRemoving(null);
    } catch (e) {
      notifications.show({
        title: "Could not remove member",
        message: e instanceof Error ? e.message : "Try again.",
        color: "red",
      });
    } finally {
      setRemoveBusy(false);
    }
  };

  const changeTemplate = async (member: User, templateKey: string | null) => {
    if (member.role === "owner") return;
    setUpdatingId(member.id);
    try {
      await adminApi.setMemberTemplate(member.id, templateKey);
      await load();
      notifications.show({
        title: "Template updated",
        message: templateKey
          ? `${member.email} is now assigned that CV template.`
          : `${member.email} no longer has a CV template assigned.`,
        color: "teal",
      });
    } catch (e) {
      notifications.show({
        title: "Template change failed",
        message: e instanceof Error ? e.message : "Try again.",
        color: "red",
      });
      await load();
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <Container size="xl" py={{ base: "md", sm: "xl" }} px={{ base: "sm", md: "md" }}>
      <Stack gap="lg">
        <Group justify="space-between" align="flex-end" wrap="wrap">
          <Stack gap={4}>
            <Group gap="xs">
              <IconUsers size={24} stroke={1.5} />
              <Title order={2}>Member management</Title>
            </Group>
            <Text c="dimmed" size="sm" maw={640}>
              Review new sign-ups, grant builder access, assign CV templates (40 smart exclusive designs), and choose
              who can manage the team's tracked applications. Assign each bidder to a team member — bidders work from
              that team member's base resume.
            </Text>
          </Stack>
          <Button variant="light" color="teal" leftSection={<IconRefresh size={16} />} onClick={load} loading={loading}>
            Refresh
          </Button>
        </Group>

        <Paper withBorder radius="lg" bg="dark.7" style={{ overflow: "hidden" }}>
          <Box style={{ overflowX: "auto" }}>
            <Table striped highlightOnHover withTableBorder={false}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Member</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th>
                    <Tooltip
                      label="Members with Team tracker access see only bidders' applications"
                      withArrow
                      multiline
                      w={240}
                    >
                      <span>Type</span>
                    </Tooltip>
                  </Table.Th>
                  <Table.Th>
                    <Tooltip
                      label="Assign each bidder to a team member — bidders generate everything from that team member's base resume (uploaded on the team member's Profile page)."
                      withArrow
                      multiline
                      w={280}
                    >
                      <span>Assigned to / Base resume</span>
                    </Tooltip>
                  </Table.Th>
                  <Table.Th>CV template</Table.Th>
                  <Table.Th>Joined</Table.Th>
                  <Table.Th>Builder access</Table.Th>
                  <Table.Th>Team tracker</Table.Th>
                  <Table.Th>
                    <Tooltip
                      label="Shows the Application questions tab in the Resume builder (uses AI credits)"
                      withArrow
                      multiline
                      w={240}
                    >
                      <span>Q&amp;A tab</span>
                    </Tooltip>
                  </Table.Th>
                  <Table.Th>
                    <Tooltip
                      label="Lets this member use Auto-fill in the browser extension (uses AI credits)"
                      withArrow
                      multiline
                      w={240}
                    >
                      <span>Auto-fill</span>
                    </Tooltip>
                  </Table.Th>
                  <Table.Th>Applications</Table.Th>
                  <Table.Th w={84} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {members.map((member) => (
                  <Table.Tr key={member.id}>
                    <Table.Td>
                      <Stack gap={2}>
                        <Text fw={600} size="sm">
                          {member.name || "—"}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {member.email}
                        </Text>
                      </Stack>
                    </Table.Td>
                    <Table.Td>
                      <Group gap={6}>
                        {member.role === "owner" ? (
                          <Badge color="grape" variant="light">
                            Owner
                          </Badge>
                        ) : null}
                        <Badge color={member.email_verified ? "teal" : "gray"} variant="outline" size="sm">
                          {member.email_verified ? "Verified" : "Unverified"}
                        </Badge>
                        <Badge color={member.has_access ? "teal" : "yellow"} variant="outline" size="sm">
                          {member.has_access ? "Approved" : "Pending"}
                        </Badge>
                        {member.has_access && member.role !== "owner" ? (
                          <Badge color="cyan" variant="light" size="sm">
                            Builder
                          </Badge>
                        ) : null}
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      {member.role === "owner" ? (
                        <Text size="sm" c="dimmed">
                          —
                        </Text>
                      ) : (
                        <SegmentedControl
                          size="xs"
                          value={member.member_type}
                          disabled={updatingId === member.id}
                          onChange={(v) => void changeType(member, v as MemberType)}
                          color={member.member_type === "bidder" ? "orange" : "blue"}
                          data={[
                            { value: "team_member", label: "Team member" },
                            { value: "bidder", label: "Bidder" },
                          ]}
                        />
                      )}
                    </Table.Td>
                    <Table.Td>
                      <TeamSetupCell
                        member={member}
                        teamMembers={teamMembers}
                        bidderCount={members.filter((m) => m.assigned_team_member_id === member.id).length}
                        disabled={updatingId === member.id}
                        onUpdated={(u) => setMembers((prev) => prev.map((m) => (m.id === u.id ? u : m)))}
                      />
                    </Table.Td>
                    <Table.Td miw={200}>
                      {member.role === "owner" ? (
                        <Text size="sm" c="dimmed">
                          {member.cv_template_label || "—"}
                        </Text>
                      ) : (
                        <Select
                          size="xs"
                          data={selectData}
                          value={member.cv_template_key || ""}
                          disabled={updatingId === member.id}
                          placeholder="Assign template"
                          searchable
                          onChange={(value) =>
                            void changeTemplate(member, value && value.length > 0 ? value : null)
                          }
                        />
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        {formatDate(member.created_at)}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {member.role === "owner" ? (
                        <Text size="sm" c="dimmed">
                          Always on
                        </Text>
                      ) : (
                        <Switch
                          checked={member.has_access}
                          disabled={!member.email_verified || updatingId === member.id}
                          onChange={(e) => void toggleAccess(member, e.currentTarget.checked)}
                          color="teal"
                          label={member.has_access ? "Granted" : "No access"}
                          size="sm"
                        />
                      )}
                    </Table.Td>
                    <Table.Td>
                      {member.role === "owner" ? (
                        <Text size="sm" c="dimmed">
                          Always on
                        </Text>
                      ) : (
                        <Tooltip
                          label={
                            member.has_access
                              ? "Lets this member see, add, edit and delete every member's tracked applications"
                              : "Grant builder access first"
                          }
                          withArrow
                          multiline
                          w={240}
                        >
                          <div>
                            <Switch
                              checked={member.can_manage_applications}
                              disabled={!member.has_access || updatingId === member.id}
                              onChange={(e) => void togglePermission(member, e.currentTarget.checked)}
                              color="grape"
                              label={member.can_manage_applications ? "Can manage" : "Own only"}
                              size="sm"
                            />
                          </div>
                        </Tooltip>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {member.role === "owner" ? (
                        <Text size="sm" c="dimmed">
                          Always on
                        </Text>
                      ) : (
                        <Switch
                          checked={member.can_use_application_questions}
                          disabled={updatingId === member.id}
                          onChange={(e) => void toggleQuestions(member, e.currentTarget.checked)}
                          color="teal"
                          label={member.can_use_application_questions ? "On" : "Off"}
                          size="sm"
                        />
                      )}
                    </Table.Td>
                    <Table.Td>
                      {member.role === "owner" ? (
                        <Text size="sm" c="dimmed">
                          Always on
                        </Text>
                      ) : (
                        <Switch
                          checked={member.can_use_autofill}
                          disabled={updatingId === member.id}
                          onChange={(e) => void toggleAutofill(member, e.currentTarget.checked)}
                          color="teal"
                          label={member.can_use_autofill ? "On" : "Off"}
                          size="sm"
                        />
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Anchor component={Link} to={`/admin/applications?member=${member.id}`} size="sm">
                        View tracker
                      </Anchor>
                    </Table.Td>
                    <Table.Td>
                      {member.role === "owner" ? null : (
                        <Group gap={4} wrap="nowrap">
                          <Tooltip label="Set password" withArrow>
                            <ActionIcon
                              variant="subtle"
                              color="teal"
                              aria-label={`Set password for ${member.email}`}
                              disabled={updatingId === member.id}
                              onClick={() => openPassword(member)}
                            >
                              <IconKey size={16} />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label="Remove member" withArrow>
                            <ActionIcon
                              variant="subtle"
                              color="red"
                              aria-label={`Remove ${member.email}`}
                              disabled={updatingId === member.id}
                              onClick={() => openRemove(member)}
                            >
                              <IconTrash size={16} />
                            </ActionIcon>
                          </Tooltip>
                        </Group>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
                {!loading && members.length === 0 ? (
                  <Table.Tr>
                    <Table.Td colSpan={11}>
                      <Text ta="center" c="dimmed" py="md">
                        No members yet.
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ) : null}
              </Table.Tbody>
            </Table>
          </Box>
        </Paper>
      </Stack>

      <Modal
        opened={pwMember != null}
        onClose={() => !pwBusy && setPwMember(null)}
        title="Set member password"
        size="md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void savePassword();
          }}
        >
          <Stack gap="md">
            <Text size="sm">
              Set a new password for <b>{pwMember?.name || pwMember?.email}</b>
              {pwMember?.name ? <> ({pwMember.email})</> : null}. Share it with them privately — they can change it
              later from their Profile page.
            </Text>
            <PasswordInput
              label="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.currentTarget.value)}
              error={pwError}
              autoComplete="new-password"
              data-autofocus
            />
            <PasswordInput
              label="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.currentTarget.value)}
              error={confirmError}
              autoComplete="new-password"
            />
            <Checkbox
              label="Sign them out of every browser and the extension"
              checked={signOutEverywhere}
              onChange={(e) => setSignOutEverywhere(e.currentTarget.checked)}
            />
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setPwMember(null)} disabled={pwBusy}>
                Cancel
              </Button>
              <Button
                type="submit"
                color="teal"
                leftSection={<IconKey size={16} />}
                loading={pwBusy}
                disabled={!canSavePassword}
              >
                Set password
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      <Modal
        opened={removing != null}
        onClose={() => !removeBusy && setRemoving(null)}
        title="Remove member?"
        size="md"
      >
        <Stack gap="md">
          <Alert color="red" variant="light" icon={<IconAlertTriangle size={18} />}>
            This permanently deletes <b>{removing?.name || removing?.email}</b> and cannot be undone.
          </Alert>
          <List size="sm" spacing={4}>
            <List.Item>Their account, profile, saved base resume and autofill profile</List.Item>
            <List.Item>All their tracked job applications and applied resumes</List.Item>
            <List.Item>Their generated tailored resumes</List.Item>
            <List.Item>Their CV template assignment (the template becomes free again)</List.Item>
          </List>
          <Text size="sm" c="dimmed">
            They're signed out everywhere immediately. They could sign up again later as a new member.
          </Text>
          <TextInput
            label={
              <>
                Type <b>{removing?.email}</b> to confirm
              </>
            }
            value={confirmText}
            onChange={(e) => setConfirmText(e.currentTarget.value)}
            autoComplete="off"
            data-autofocus
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setRemoving(null)} disabled={removeBusy}>
              Cancel
            </Button>
            <Button
              color="red"
              leftSection={<IconTrash size={16} />}
              loading={removeBusy}
              disabled={confirmText.trim().toLowerCase() !== (removing?.email || "").toLowerCase()}
              onClick={confirmRemove}
            >
              Remove member
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Container>
  );
}
