"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  Save,
  KeyRound,
  ShieldCheck,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Copy,
  Check,
  AtSign,
  SlidersHorizontal,
  Database,
  Loader2,
  ExternalLink,
  Building2,
  Users,
  Plus,
  UserPlus,
  Lock,
  Unlock,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Input,
  Label,
  Select,
  Textarea,
} from "@/components/ui/form-controls";
import { useToast } from "@/components/ui/toast";
import type {
  HealthResponse,
  IntegrationDTO,
  WorkspaceDTO,
} from "@/lib/types";
import type { AIProviderId } from "@/lib/ai/provider";
import { formatRelativeTime } from "@/lib/utils";
import { SocialChannelsCard } from "@/components/settings/social-channels-card";

interface CatalogItem {
  name: string;
  description: string;
  defaultModel: string;
  models: string[];
  defaultBaseUrl: string;
  keyPlaceholder: string;
}

interface IntegrationsResponse {
  encryptionConfigured: boolean;
  metaRedirectUri: string;
  catalog: Record<AIProviderId, CatalogItem>;
  integrations: IntegrationDTO[];
  hasSharedAiKey?: boolean;
  hasSharedMetaApp?: boolean;
}

interface ThreadsAccountDTO {
  id: string;
  threadsUserId: string;
  username: string;
  displayName: string | null;
  tokenExpiresAt: string | null;
  scopes: string[];
  status: string;
  lastSyncedAt: string | null;
}

interface TeamUserDTO {
  id: string;
  username: string;
  displayName: string;
  role: "admin" | "staff";
  isActive: boolean;
  workspaceIds: string[];
  canPublish: boolean;
  assignedWorkspaces: Array<{ id: string; name: string; canPublish: boolean }>;
  createdAt: string;
}

interface WorkspaceListItem {
  id: string;
  name: string;
  niche: string;
}

function SettingsContent() {
  const { notify } = useToast();
  const searchParams = useSearchParams();

  const [loading, setLoading] = React.useState(true);
  const [isAdmin, setIsAdmin] = React.useState(false);
  const [currentUserId, setCurrentUserId] = React.useState<string>("");

  const [workspace, setWorkspace] = React.useState<WorkspaceDTO | null>(null);
  const [allWorkspaces, setAllWorkspaces] = React.useState<WorkspaceListItem[]>([]);
  const [integrationsData, setIntegrationsData] =
    React.useState<IntegrationsResponse | null>(null);
  const [threadsAccounts, setThreadsAccounts] = React.useState<
    ThreadsAccountDTO[]
  >([]);
  const [teamUsers, setTeamUsers] = React.useState<TeamUserDTO[]>([]);
  const [health, setHealth] = React.useState<HealthResponse | null>(null);

  // Workspace profile state
  const [name, setName] = React.useState("");
  const [niche, setNiche] = React.useState("");
  const [targetAudience, setTargetAudience] = React.useState("");
  const [contentGoals, setContentGoals] = React.useState("");
  const [defaultLanguage, setDefaultLanguage] = React.useState("vi");
  const [timezone, setTimezone] = React.useState("Asia/Ho_Chi_Minh");
  const [savingWorkspace, setSavingWorkspace] = React.useState(false);

  // Create new Page/Workspace state
  const [newWsName, setNewWsName] = React.useState("");
  const [newWsNiche, setNewWsNiche] = React.useState("");
  const [creatingWs, setCreatingWs] = React.useState(false);

  // Guardrails state
  const [requireApprovalForAi, setRequireApprovalForAi] = React.useState(true);
  const [autoPublishEnabled, setAutoPublishEnabled] = React.useState(false);
  const [autoPublishDailyLimit, setAutoPublishDailyLimit] = React.useState(3);
  const [autoPublishWindowStart, setAutoPublishWindowStart] =
    React.useState("08:00");
  const [autoPublishWindowEnd, setAutoPublishWindowEnd] =
    React.useState("22:00");
  const [savingGuardrails, setSavingGuardrails] = React.useState(false);

  // AI provider form state
  const [aiProvider, setAiProvider] = React.useState<AIProviderId>("openai");
  const [aiApiKey, setAiApiKey] = React.useState("");
  const [aiModel, setAiModel] = React.useState("gpt-4.1-mini");
  const [aiBaseUrl, setAiBaseUrl] = React.useState("https://api.openai.com/v1");
  const [savingAi, setSavingAi] = React.useState(false);
  const [testingProvider, setTestingProvider] = React.useState<string | null>(
    null
  );
  const [deletingProvider, setDeletingProvider] = React.useState<string | null>(
    null
  );

  // Meta Threads form state
  const [metaAppId, setMetaAppId] = React.useState("");
  const [metaAppSecret, setMetaAppSecret] = React.useState("");
  const [savingMeta, setSavingMeta] = React.useState(false);
  const [copiedUri, setCopiedUri] = React.useState(false);

  // Team member creation form
  const [newUsername, setNewUsername] = React.useState("");
  const [newDisplayName, setNewDisplayName] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [newRole, setNewRole] = React.useState<"staff" | "admin">("staff");
  const [newUserWsIds, setNewUserWsIds] = React.useState<string[]>([]);
  const [newUserCanPublish, setNewUserCanPublish] = React.useState(false);
  const [creatingUser, setCreatingUser] = React.useState(false);

  // Quick edit team member
  const [editingUserId, setEditingUserId] = React.useState<string | null>(null);
  const [editUserPassword, setEditUserPassword] = React.useState("");
  const [editUserWsIds, setEditUserWsIds] = React.useState<string[]>([]);
  const [editUserCanPublish, setEditUserCanPublish] = React.useState(false);
  const [savingUserEdit, setSavingUserEdit] = React.useState(false);

  // My own account profile (ID / Display Name / Password)
  const [myUsername, setMyUsername] = React.useState("");
  const [myDisplayName, setMyDisplayName] = React.useState("");
  const [myCurrentPassword, setMyCurrentPassword] = React.useState("");
  const [myNewPassword, setMyNewPassword] = React.useState("");
  const [savingMyProfile, setSavingMyProfile] = React.useState(false);

  // Notify OAuth callback result once
  const notifiedOAuthRef = React.useRef(false);
  React.useEffect(() => {
    if (notifiedOAuthRef.current) return;
    const connected = searchParams.get("threads_connected");
    const err = searchParams.get("threads_error");
    if (connected) {
      notifiedOAuthRef.current = true;
      notify({
        type: "success",
        title: `Đã kết nối tài khoản Threads @${connected}`,
        description: "Tài khoản đã được lưu mã hóa AES-256-GCM vào Page hiện tại.",
      });
    } else if (err) {
      notifiedOAuthRef.current = true;
      notify({
        type: "error",
        title: "Kết nối Meta Threads OAuth thất bại",
        description: err,
      });
    }
  }, [searchParams, notify]);

  const fetchSettingsPayload = React.useCallback(async () => {
    const meRes = await fetch("/api/auth/me", { cache: "no-store" });
    const meJson = await meRes.json();
    const adminFlag = Boolean(meJson?.isAdmin);

    const [wsRes, accRes, healthRes, listWsRes, intRes, teamRes] =
      await Promise.all([
        fetch("/api/workspace", { cache: "no-store" }),
        fetch("/api/threads/accounts", { cache: "no-store" }),
        fetch("/api/health", { cache: "no-store" }),
        fetch("/api/workspaces", { cache: "no-store" }),
        adminFlag
          ? fetch("/api/settings/integrations", { cache: "no-store" })
          : Promise.resolve(null),
        adminFlag
          ? fetch("/api/team/users", { cache: "no-store" })
          : Promise.resolve(null),
      ]);

    const [wsJson, accJson, healthJson, listWsJson, intJson, teamJson] =
      await Promise.all([
        wsRes.json(),
        accRes.json(),
        healthRes.json(),
        listWsRes.json(),
        intRes ? intRes.json() : Promise.resolve(null),
        teamRes ? teamRes.json() : Promise.resolve(null),
      ]);

    return {
      meJson,
      adminFlag,
      wsJson,
      accJson,
      healthJson,
      listWsJson,
      intJson,
      teamJson,
    };
  }, []);

  const applyPayload = React.useCallback(
    (payload: Awaited<ReturnType<typeof fetchSettingsPayload>>) => {
      setIsAdmin(payload.adminFlag);
      setCurrentUserId(payload.meJson?.user?.id ?? "");
      setMyUsername(payload.meJson?.user?.username ?? "");
      setMyDisplayName(payload.meJson?.user?.displayName ?? "");

      if (payload.wsJson?.workspace) {
        const w: WorkspaceDTO = payload.wsJson.workspace;
        setWorkspace(w);
        setName(w.name);
        setNiche(w.niche);
        setTargetAudience(w.targetAudience);
        setContentGoals(w.contentGoals);
        setDefaultLanguage(w.defaultLanguage);
        setTimezone(w.timezone);
        setRequireApprovalForAi(w.requireApprovalForAi);
        setAutoPublishEnabled(w.autoPublishEnabled);
        setAutoPublishDailyLimit(w.autoPublishDailyLimit);
        setAutoPublishWindowStart(w.autoPublishWindowStart);
        setAutoPublishWindowEnd(w.autoPublishWindowEnd);
        setNewUserWsIds((prev) => (prev.length > 0 ? prev : [w.id]));
      }

      setAllWorkspaces(payload.listWsJson?.workspaces ?? []);
      setThreadsAccounts(payload.accJson?.accounts ?? []);
      if (payload.intJson?.catalog) setIntegrationsData(payload.intJson);
      if (payload.teamJson?.users) setTeamUsers(payload.teamJson.users);
      setHealth(payload.healthJson);
    },
    []
  );

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    try {
      const payload = await fetchSettingsPayload();
      applyPayload(payload);
    } catch {
      notify({
        type: "error",
        title: "Không thể tải trang Settings",
        description: "Kiểm tra kết nối tới backend và PostgreSQL.",
      });
    } finally {
      setLoading(false);
    }
  }, [applyPayload, fetchSettingsPayload, notify]);

  React.useEffect(() => {
    let active = true;
    fetchSettingsPayload()
      .then((payload) => {
        if (active) applyPayload(payload);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyPayload, fetchSettingsPayload]);

  const handleProviderChange = (next: AIProviderId) => {
    setAiProvider(next);
    const meta = integrationsData?.catalog?.[next];
    if (meta) {
      setAiModel(meta.defaultModel);
      setAiBaseUrl(meta.defaultBaseUrl);
    }
  };

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWorkspace(true);
    try {
      const res = await fetch("/api/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          niche,
          targetAudience,
          contentGoals,
          defaultLanguage,
          timezone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lưu thất bại.");
      setWorkspace(data.workspace);
      notify({
        type: "success",
        title: "Đã lưu hồ sơ Page / Workspace",
      });
      await loadAll();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi lưu Workspace",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSavingWorkspace(false);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    setCreatingWs(true);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newWsName, niche: newWsNiche }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Tạo Page thất bại.");
      notify({
        type: "success",
        title: `Đã tạo Page mới "${data.workspace.name}"`,
        description: "Đang chuyển sang Page vừa tạo...",
      });
      window.location.reload();
    } catch (err) {
      notify({
        type: "error",
        title: "Không thể tạo Page mới",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setCreatingWs(false);
    }
  };

  const handleSwitchWorkspace = async (workspaceId: string) => {
    const res = await fetch("/api/workspaces/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId }),
    });
    if (res.ok) window.location.reload();
  };

  const handleDeleteWorkspace = async (id: string, wsName: string) => {
    const res = await fetch(`/api/workspaces/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      notify({
        type: "error",
        title: "Không thể xóa Page",
        description: data.error,
      });
      return;
    }
    notify({ type: "info", title: `Đã xóa Page "${wsName}"` });
    window.location.reload();
  };

  const handleSaveGuardrails = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGuardrails(true);
    try {
      const res = await fetch("/api/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requireApprovalForAi,
          autoPublishEnabled,
          autoPublishDailyLimit: Number(autoPublishDailyLimit),
          autoPublishWindowStart,
          autoPublishWindowEnd,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lưu thất bại.");
      setWorkspace(data.workspace);
      notify({
        type: "success",
        title: "Đã cập nhật chính sách kiểm duyệt",
      });
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi lưu chính sách",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSavingGuardrails(false);
    }
  };

  const handleSaveAiCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAi(true);
    try {
      const res = await fetch("/api/settings/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "ai",
          provider: aiProvider,
          apiKey: aiApiKey,
          defaultModel: aiModel,
          baseUrl: aiBaseUrl,
          setActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể lưu API key.");
      setAiApiKey("");
      notify({
        type: "success",
        title: "Đã mã hóa và lưu AI Provider Key",
        description: "Bấm 'Kiểm tra kết nối' để xác thực.",
      });
      await loadAll();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi lưu AI Key",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSavingAi(false);
    }
  };

  const handleSaveMetaCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMeta(true);
    try {
      const res = await fetch("/api/settings/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "meta_threads",
          appId: metaAppId,
          appSecret: metaAppSecret,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lưu Meta App thất bại.");
      setMetaAppId("");
      setMetaAppSecret("");
      notify({
        type: "success",
        title: "Đã lưu Meta Threads App Credentials",
      });
      await loadAll();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi lưu Meta App",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSavingMeta(false);
    }
  };

  const handleTestProvider = async (provider: string) => {
    setTestingProvider(provider);
    try {
      const res = await fetch("/api/settings/integrations/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const data = await res.json();
      notify({
        type: data.ok ? "success" : "error",
        title: data.ok ? "Kiểm thử thành công" : "Kiểm thử thất bại",
        description: data.message,
      });
      await loadAll();
    } finally {
      setTestingProvider(null);
    }
  };

  const handleDeleteProvider = async (provider: string) => {
    setDeletingProvider(provider);
    try {
      const res = await fetch(
        `/api/settings/integrations?provider=${encodeURIComponent(provider)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        notify({ type: "info", title: `Đã xóa tích hợp ${provider}` });
        await loadAll();
      }
    } finally {
      setDeletingProvider(null);
    }
  };

  const handleStartThreadsOAuth = async () => {
    try {
      const res = await fetch("/api/auth/threads/start");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || "Chưa cấu hình Meta App ID & App Secret."
        );
      }
      window.location.href = data.authorizeUrl;
    } catch (err) {
      notify({
        type: "error",
        title: "Chưa thể mở Meta Threads OAuth",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    }
  };

  const handleDisconnectThreadsAccount = async (id: string, username: string) => {
    const res = await fetch(`/api/threads/accounts/${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      notify({
        type: "info",
        title: `Đã ngắt kết nối @${username}`,
      });
      await loadAll();
    }
  };

  const handleCreateTeamUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    try {
      const res = await fetch("/api/team/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: newUsername,
          displayName: newDisplayName,
          password: newPassword,
          role: newRole,
          workspaceIds: newUserWsIds,
          canPublish: newUserCanPublish,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tạo tài khoản.");
      setNewUsername("");
      setNewDisplayName("");
      setNewPassword("");
      setNewUserCanPublish(false);
      notify({
        type: "success",
        title: `Đã tạo tài khoản @${data.user.username}`,
        description: "Gửi username & mật khẩu cho nhân viên để đăng nhập.",
      });
      await loadAll();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi tạo tài khoản",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setCreatingUser(false);
    }
  };

  const openEditUser = (u: TeamUserDTO) => {
    setEditingUserId(u.id);
    setEditUserPassword("");
    setEditUserWsIds(u.workspaceIds);
    setEditUserCanPublish(u.canPublish);
  };

  const handleSaveUserEdit = async (userId: string) => {
    setSavingUserEdit(true);
    try {
      const res = await fetch(`/api/team/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: editUserPassword || undefined,
          workspaceIds: editUserWsIds,
          canPublish: editUserCanPublish,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cập nhật thất bại.");
      setEditingUserId(null);
      notify({ type: "success", title: "Đã cập nhật quyền nhân viên" });
      await loadAll();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi cập nhật nhân viên",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSavingUserEdit(false);
    }
  };

  const handleToggleUserActive = async (u: TeamUserDTO) => {
    const res = await fetch(`/api/team/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    if (res.ok) {
      notify({
        type: "info",
        title: u.isActive
          ? `Đã khóa tài khoản @${u.username}`
          : `Đã mở khóa @${u.username}`,
      });
      await loadAll();
    }
  };

  const handleSaveMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMyProfile(true);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: myUsername,
          displayName: myDisplayName,
          currentPassword: myCurrentPassword,
          newPassword: myNewPassword || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể cập nhật tài khoản.");
      }
      setMyCurrentPassword("");
      setMyNewPassword("");
      notify({
        type: "success",
        title: "Đã cập nhật tài khoản của bạn",
        description: `Username: @${data.user.username} · ${data.user.displayName}`,
      });
      await loadAll();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi cập nhật tài khoản",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSavingMyProfile(false);
    }
  };

  const handleDeleteUser = async (u: TeamUserDTO) => {
    const res = await fetch(`/api/team/users/${u.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      notify({ type: "error", title: "Lỗi", description: data.error });
      return;
    }
    notify({ type: "info", title: `Đã xóa tài khoản @${u.username}` });
    await loadAll();
  };

  const toggleWsSelection = (
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    wsId: string
  ) => {
    setter(list.includes(wsId) ? list.filter((i) => i !== wsId) : [...list, wsId]);
  };

  const copyRedirectUri = async () => {
    if (!integrationsData?.metaRedirectUri) return;
    try {
      await navigator.clipboard.writeText(integrationsData.metaRedirectUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 2000);
    } catch {
      notify({
        type: "info",
        title: "Redirect URI",
        description: integrationsData.metaRedirectUri,
      });
    }
  };

  const aiIntegrations =
    integrationsData?.integrations.filter(
      (i) => i.provider !== "meta_threads"
    ) ?? [];
  const metaIntegration =
    integrationsData?.integrations.find((i) => i.provider === "meta_threads") ??
    null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Settings, Team &amp; Multi-Page
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Quản lý Page/Workspace hiện tại ({workspace?.name || "..."}), danh sách nhiều tài khoản Threads, nhân viên &amp; phân quyền và cấu hình AI.
          </p>
        </div>
        <Badge variant={isAdmin ? "default" : "secondary"}>
          Quyền hiện tại: {isAdmin ? "Admin" : "Nhân viên"}
        </Badge>
      </div>

      {!isAdmin && !loading && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          <strong>Chế độ Nhân viên:</strong> Bạn đang xem thông tin của Page{" "}
          <strong>{workspace?.name}</strong>. Các cấu hình khóa API, Meta Threads App, phân quyền nhân viên và giới hạn Auto-Publish chỉ hiển thị với tài khoản <strong>Admin</strong>.
        </div>
      )}

      {/* My Own Account (ID / Display Name / Password) */}
      <Card id="my-account">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-zinc-600" />
            Tài khoản của tôi (Đổi ID đăng nhập &amp; Mật khẩu)
          </CardTitle>
          <CardDescription>
            Thay đổi tên đăng nhập (ID), tên hiển thị hoặc mật khẩu của chính bạn. Bắt buộc nhập mật khẩu hiện tại để xác nhận.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveMyProfile} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="my-username-input">Tên đăng nhập (ID)</Label>
                <Input
                  id="my-username-input"
                  value={myUsername}
                  onChange={(e) => setMyUsername(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="my-displayname-input">Tên hiển thị</Label>
                <Input
                  id="my-displayname-input"
                  value={myDisplayName}
                  onChange={(e) => setMyDisplayName(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="my-current-password">
                  Mật khẩu hiện tại (bắt buộc để xác nhận)
                </Label>
                <Input
                  id="my-current-password"
                  type="password"
                  value={myCurrentPassword}
                  onChange={(e) => setMyCurrentPassword(e.target.value)}
                  placeholder="Nhập mật khẩu đang dùng"
                  autoComplete="current-password"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="my-new-password">
                  Mật khẩu mới (bỏ trống nếu giữ nguyên)
                </Label>
                <Input
                  id="my-new-password"
                  type="password"
                  value={myNewPassword}
                  onChange={(e) => setMyNewPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  autoComplete="new-password"
                  minLength={myNewPassword ? 6 : undefined}
                />
              </div>
            </div>
            <div className="flex justify-end border-t border-stone-100 pt-3">
              <Button
                id="save-my-profile-btn"
                type="submit"
                disabled={savingMyProfile || loading}
              >
                {savingMyProfile ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Lưu thông tin tài khoản
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 1. Active Workspace Profile */}
      <Card id="workspace-profile">
        <CardHeader>
          <CardTitle>1. Hồ sơ Page / Workspace hiện tại</CardTitle>
          <CardDescription>
            Mỗi Page có ngữ cảnh thương hiệu, Brand Voice, lịch nội dung và danh sách tài khoản Threads riêng biệt.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveWorkspace} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ws-name">Tên Page / Workspace</Label>
                <Input
                  id="ws-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={loading || !isAdmin}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ws-niche">Lĩnh vực hoạt động (Niche)</Label>
                <Input
                  id="ws-niche"
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  placeholder="VD: Tarot, Lenormand, Tử vi & Chiêm tinh Gen Z"
                  disabled={loading || !isAdmin}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ws-audience">Chân dung độc giả mục tiêu</Label>
                <Textarea
                  id="ws-audience"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  disabled={loading || !isAdmin}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ws-goals">Mục tiêu nội dung chính</Label>
                <Textarea
                  id="ws-goals"
                  value={contentGoals}
                  onChange={(e) => setContentGoals(e.target.value)}
                  disabled={loading || !isAdmin}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ws-language">Ngôn ngữ mặc định</Label>
                <Select
                  id="ws-language"
                  value={defaultLanguage}
                  onChange={(e) => setDefaultLanguage(e.target.value)}
                  disabled={loading || !isAdmin}
                >
                  <option value="vi">Tiếng Việt</option>
                  <option value="en">English</option>
                  <option value="bilingual">Song ngữ (Việt – Anh)</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ws-timezone">Múi giờ lịch đăng</Label>
                <Select
                  id="ws-timezone"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  disabled={loading || !isAdmin}
                >
                  <option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh (GMT+7)</option>
                  <option value="Asia/Singapore">Asia/Singapore (GMT+8)</option>
                  <option value="UTC">UTC (GMT+0)</option>
                </Select>
              </div>
            </div>

            {isAdmin && (
              <div className="flex items-center justify-between border-t border-stone-100 pt-4">
                <span className="text-xs text-zinc-400">
                  {workspace?.updatedAt
                    ? `Cập nhật: ${formatRelativeTime(workspace.updatedAt)}`
                    : ""}
                </span>
                <Button
                  id="save-workspace-btn"
                  type="submit"
                  disabled={savingWorkspace || loading}
                >
                  {savingWorkspace ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Lưu hồ sơ Page này
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {/* 2. Multi-Page / Workspace Manager (Admin Only) */}
      {isAdmin && (
        <Card id="workspaces-manager">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-zinc-600" />
              2. Quản lý nhiều Page / Workspace ({allWorkspaces.length})
            </CardTitle>
            <CardDescription>
              Tạo mỗi Page hoặc thương hiệu thành 1 Workspace độc lập (kho ý tưởng, Brand Voice, lịch và tài khoản Threads tách biệt hoàn toàn).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2.5 sm:grid-cols-2">
              {allWorkspaces.map((ws) => {
                const isCurrent = ws.id === workspace?.id;
                return (
                  <div
                    key={ws.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border p-3 ${
                      isCurrent
                        ? "border-zinc-900 bg-zinc-900/[0.03]"
                        : "border-stone-200 bg-white"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-zinc-900">
                          {ws.name}
                        </span>
                        {isCurrent && <Badge variant="default">Đang mở</Badge>}
                      </div>
                      <div className="truncate text-xs text-zinc-500">
                        {ws.niche || "Chưa điền lĩnh vực"}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {!isCurrent && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleSwitchWorkspace(ws.id)}
                        >
                          Chuyển sang
                        </Button>
                      )}
                      {allWorkspaces.length > 1 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteWorkspace(ws.id, ws.name)}
                          className="text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleCreateWorkspace}
              className="grid gap-3 rounded-xl border border-stone-200 bg-stone-50/60 p-3.5 sm:grid-cols-12"
            >
              <div className="space-y-1 sm:col-span-5">
                <Label htmlFor="new-ws-name">Tên Page / Workspace mới</Label>
                <Input
                  id="new-ws-name"
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder="VD: Page Tử Vi & Bản Đồ Sao"
                  className="bg-white"
                  required
                />
              </div>
              <div className="space-y-1 sm:col-span-4">
                <Label htmlFor="new-ws-niche">Lĩnh vực (tùy chọn)</Label>
                <Input
                  id="new-ws-niche"
                  value={newWsNiche}
                  onChange={(e) => setNewWsNiche(e.target.value)}
                  placeholder="VD: Tử vi, Chiêm tinh..."
                  className="bg-white"
                />
              </div>
              <div className="flex items-end sm:col-span-3">
                <Button
                  id="create-workspace-btn"
                  type="submit"
                  disabled={creatingWs}
                  className="w-full"
                >
                  {creatingWs ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  Tạo Page mới
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* 3. Connected Meta Threads Accounts (Multi-Account Manager) */}
      <Card id="meta-threads">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <AtSign className="h-4 w-4 text-zinc-600" />
                3. Tài khoản Meta Threads của Page này ({threadsAccounts.length})
              </CardTitle>
              <CardDescription className="mt-1">
                Hỗ trợ kết nối nhiều tài khoản Threads cùng lúc trong mỗi Page. Muốn thêm nick mới, hãy đăng xuất nick cũ trên Threads (hoặc mở tab ẩn danh) rồi bấm Kết nối.
              </CardDescription>
            </div>
            {isAdmin && (
              <Button
                id="start-meta-oauth-btn"
                size="sm"
                onClick={handleStartThreadsOAuth}
              >
                <Plus className="h-3.5 w-3.5" />
                Kết nối thêm nick Threads (OAuth 2.0)
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Connected accounts list */}
          {threadsAccounts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-stone-200 bg-stone-50/50 p-5 text-center text-xs text-zinc-500">
              Page <strong>{workspace?.name}</strong> chưa kết nối tài khoản Threads nào.
            </div>
          ) : (
            <div className="space-y-2">
              {threadsAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="flex flex-col gap-2 rounded-lg border border-stone-200 bg-stone-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-950">
                        @{acc.username}
                      </span>
                      {acc.displayName && acc.displayName !== acc.username && (
                        <span className="text-xs text-zinc-500">
                          ({acc.displayName})
                        </span>
                      )}
                      <Badge variant="success">Đã kết nối</Badge>
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500">
                      ID: {acc.threadsUserId}
                      {acc.tokenExpiresAt
                        ? ` · Token hết hạn: ${new Date(acc.tokenExpiresAt).toLocaleDateString("vi-VN")}`
                        : ""}
                    </div>
                  </div>
                  {isAdmin && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        handleDisconnectThreadsAccount(acc.id, acc.username)
                      }
                      className="text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Ngắt kết nối
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Meta App Config (Admin only) */}
          {isAdmin && (
            <>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 text-xs leading-relaxed text-zinc-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-zinc-900">
                    Cấu hình Meta Threads App (dùng chung cho mọi Page)
                  </span>
                  {integrationsData?.hasSharedMetaApp && !metaIntegration && (
                    <Badge variant="success">
                      Đang kế thừa Meta App đã lưu từ Page chính
                    </Badge>
                  )}
                </div>
                <p className="mt-1.5 text-zinc-600">
                  Khai báo Redirect Callback URL sau tại{" "}
                  <a
                    href="https://developers.facebook.com/apps"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium text-zinc-950 underline"
                  >
                    Meta for Developers
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  :
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="flex-1 overflow-x-auto rounded-lg border border-stone-200 bg-white px-3 py-2 font-mono text-xs text-zinc-900">
                    {integrationsData?.metaRedirectUri ??
                      "http://localhost:3000/api/auth/threads/callback"}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={copyRedirectUri}
                  >
                    {copiedUri ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedUri ? "Đã copy" : "Copy"}
                  </Button>
                </div>
              </div>

              {metaIntegration && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50/60 p-3">
                  <div>
                    <div className="text-sm font-semibold text-zinc-900">
                      Meta Threads App (Đã lưu tại Page này)
                    </div>
                    <div className="font-mono text-xs text-zinc-500">
                      {metaIntegration.keyHint}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleTestProvider("meta_threads")}
                      disabled={testingProvider === "meta_threads"}
                    >
                      Kiểm tra cấu hình
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteProvider("meta_threads")}
                      className="text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )}

              <form
                onSubmit={handleSaveMetaCredential}
                className="grid gap-4 rounded-xl border border-stone-200/80 bg-white p-4 sm:grid-cols-2"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="meta-app-id">Threads App ID</Label>
                  <Input
                    id="meta-app-id"
                    value={metaAppId}
                    onChange={(e) => setMetaAppId(e.target.value)}
                    placeholder="Nhập Threads App ID"
                    autoComplete="off"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="meta-app-secret">Threads App Secret</Label>
                  <Input
                    id="meta-app-secret"
                    type="password"
                    value={metaAppSecret}
                    onChange={(e) => setMetaAppSecret(e.target.value)}
                    placeholder="Mã hóa AES-256-GCM"
                    autoComplete="off"
                    required
                  />
                </div>
                <div className="flex justify-end sm:col-span-2">
                  <Button id="save-meta-btn" type="submit" disabled={savingMeta}>
                    {savingMeta ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Lưu Meta App Credentials
                  </Button>
                </div>
              </form>
            </>
          )}
        </CardContent>
      </Card>

      {/* 3b. Facebook / Instagram / TikTok Channels */}
      <SocialChannelsCard isAdmin={isAdmin} />

      {/* 4. Team Members & Permissions (Admin Only) */}
      {isAdmin && (
        <Card id="team-manager">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-zinc-600" />
              4. Quản lý Nhân viên &amp; Phân quyền ({teamUsers.length})
            </CardTitle>
            <CardDescription>
              Tạo tài khoản cho nhân viên và chọn chính xác những Page/Workspace họ được phép truy cập. Mặc định nhân viên chỉ viết &amp; gửi bài chờ duyệt (không xem được API Key).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* Existing users */}
            <div className="space-y-2.5">
              {teamUsers.map((u) => {
                const isSelf = u.id === currentUserId;
                const isEditing = editingUserId === u.id;
                return (
                  <div
                    key={u.id}
                    className="rounded-lg border border-stone-200 bg-stone-50/50 p-3.5"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-zinc-900">
                            {u.displayName}
                          </span>
                          <span className="font-mono text-xs text-zinc-500">
                            @{u.username}
                          </span>
                          <Badge
                            variant={u.role === "admin" ? "default" : "secondary"}
                          >
                            {u.role === "admin" ? "Admin" : "Nhân viên"}
                          </Badge>
                          {!u.isActive && <Badge variant="danger">Đã khóa</Badge>}
                          {u.role === "staff" && u.canPublish && (
                            <Badge variant="warning">Được duyệt &amp; đăng</Badge>
                          )}
                        </div>
                        <div className="text-xs text-zinc-500">
                          {u.role === "admin"
                            ? "Toàn quyền trên tất cả Page/Workspace"
                            : u.assignedWorkspaces.length > 0
                              ? `Page được giao: ${u.assignedWorkspaces.map((w) => w.name).join(", ")}`
                              : "Chưa được giao Page nào"}
                        </div>
                      </div>

                      {!isSelf && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              isEditing
                                ? setEditingUserId(null)
                                : openEditUser(u)
                            }
                          >
                            {isEditing ? "Đóng" : "Phân quyền / Đổi MK"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            title={u.isActive ? "Khóa tài khoản" : "Mở khóa"}
                            onClick={() => handleToggleUserActive(u)}
                          >
                            {u.isActive ? (
                              <Lock className="h-3.5 w-3.5" />
                            ) : (
                              <Unlock className="h-3.5 w-3.5 text-emerald-600" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteUser(u)}
                            className="text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>

                    {isEditing && (
                      <div className="mt-3 space-y-3 border-t border-stone-200 pt-3">
                        {u.role === "staff" && (
                          <>
                            <div className="space-y-1.5">
                              <Label>Chọn các Page nhân viên này được làm việc:</Label>
                              <div className="flex flex-wrap gap-2">
                                {allWorkspaces.map((ws) => (
                                  <label
                                    key={ws.id}
                                    className="flex cursor-pointer items-center gap-1.5 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={editUserWsIds.includes(ws.id)}
                                      onChange={() =>
                                        toggleWsSelection(
                                          editUserWsIds,
                                          setEditUserWsIds,
                                          ws.id
                                        )
                                      }
                                      className="accent-zinc-900"
                                    />
                                    {ws.name}
                                  </label>
                                ))}
                              </div>
                            </div>
                            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-700">
                              <input
                                type="checkbox"
                                checked={editUserCanPublish}
                                onChange={(e) =>
                                  setEditUserCanPublish(e.target.checked)
                                }
                                className="accent-zinc-900"
                              />
                              Cho phép nhân viên này tự duyệt bài, lên lịch và đăng lên Threads
                            </label>
                          </>
                        )}
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Input
                            type="password"
                            value={editUserPassword}
                            onChange={(e) => setEditUserPassword(e.target.value)}
                            placeholder="Nhập mật khẩu mới nếu muốn đặt lại (bỏ trống nếu giữ nguyên)"
                            className="bg-white"
                          />
                          <Button
                            size="sm"
                            onClick={() => handleSaveUserEdit(u.id)}
                            disabled={savingUserEdit}
                          >
                            {savingUserEdit && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            Lưu thay đổi
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Create new team account form */}
            <form
              onSubmit={handleCreateTeamUser}
              className="space-y-4 rounded-xl border border-stone-200 bg-white p-4"
            >
              <div className="text-sm font-semibold text-zinc-900">
                + Tạo tài khoản Nhân viên / Co-Admin mới
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="team-new-username">Tên đăng nhập</Label>
                  <Input
                    id="team-new-username"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="VD: linh.content"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="team-new-displayname">Tên hiển thị</Label>
                  <Input
                    id="team-new-displayname"
                    value={newDisplayName}
                    onChange={(e) => setNewDisplayName(e.target.value)}
                    placeholder="VD: Linh (Content)"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="team-new-password">Mật khẩu (≥ 6 ký tự)</Label>
                  <Input
                    id="team-new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Nhập mật khẩu"
                    minLength={6}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="team-new-role">Vai trò</Label>
                  <Select
                    id="team-new-role"
                    value={newRole}
                    onChange={(e) =>
                      setNewRole(e.target.value as "staff" | "admin")
                    }
                  >
                    <option value="staff">Nhân viên (Chỉ Page được giao)</option>
                    <option value="admin">Admin (Toàn quyền)</option>
                  </Select>
                </div>
              </div>

              {newRole === "staff" && (
                <div className="space-y-2.5 rounded-lg border border-stone-100 bg-stone-50/70 p-3">
                  <div className="text-xs font-medium text-zinc-700">
                    Phân quyền Page/Workspace cho nhân viên này:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {allWorkspaces.map((ws) => (
                      <label
                        key={ws.id}
                        className="flex cursor-pointer items-center gap-1.5 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={newUserWsIds.includes(ws.id)}
                          onChange={() =>
                            toggleWsSelection(
                              newUserWsIds,
                              setNewUserWsIds,
                              ws.id
                            )
                          }
                          className="accent-zinc-900"
                        />
                        {ws.name}
                      </label>
                    ))}
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-700">
                    <input
                      id="team-new-can-publish"
                      type="checkbox"
                      checked={newUserCanPublish}
                      onChange={(e) => setNewUserCanPublish(e.target.checked)}
                      className="accent-zinc-900"
                    />
                    Cho phép nhân viên tự duyệt bài &amp; đăng lên Threads (bỏ tích = bắt buộc gửi Admin duyệt)
                  </label>
                </div>
              )}

              <div className="flex justify-end">
                <Button
                  id="create-team-user-btn"
                  type="submit"
                  disabled={creatingUser}
                >
                  {creatingUser ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UserPlus className="h-4 w-4" />
                  )}
                  Tạo tài khoản
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* 5. AI Provider Vault (Admin Only) */}
      {isAdmin && (
        <Card id="ai-provider">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-zinc-600" />
                  5. AI Provider Vault (Mã hóa AES-256-GCM)
                </CardTitle>
                <CardDescription className="mt-1">
                  Cấu hình 1 lần là tự động dùng chung cho mọi Page/Workspace (hoặc bạn có thể lưu khóa riêng cho từng Page).
                </CardDescription>
              </div>
              <div className="flex items-center gap-1.5">
                {integrationsData?.hasSharedAiKey &&
                  aiIntegrations.length === 0 && (
                    <Badge variant="success">
                      Đang dùng chung AI Key từ Page chính
                    </Badge>
                  )}
                <Badge
                  variant={
                    integrationsData?.encryptionConfigured ? "success" : "danger"
                  }
                >
                  <ShieldCheck className="h-3 w-3" />
                  {integrationsData?.encryptionConfigured
                    ? "Vault Ready"
                    : "Thiếu Key"}
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {aiIntegrations.length > 0 && (
              <div className="space-y-2.5">
                {aiIntegrations.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 rounded-lg border border-stone-200 bg-stone-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-900">
                          {item.label}
                        </span>
                        {item.isActive && <Badge variant="default">Active</Badge>}
                        <Badge
                          variant={
                            item.status === "verified"
                              ? "success"
                              : item.status === "error"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {item.status === "verified"
                            ? "Đã xác thực"
                            : item.status === "error"
                              ? "Lỗi xác thực"
                              : "Chưa kiểm thử"}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-zinc-500">
                        <span>Key: {item.keyHint}</span>
                        <span>Model: {item.defaultModel}</span>
                      </div>
                      {item.lastError && (
                        <p className="text-xs text-red-600">{item.lastError}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        id={`test-provider-${item.provider}`}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleTestProvider(item.provider)}
                        disabled={testingProvider === item.provider}
                      >
                        {testingProvider === item.provider ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Kiểm tra kết nối
                      </Button>
                      <Button
                        id={`delete-provider-${item.provider}`}
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteProvider(item.provider)}
                        disabled={deletingProvider === item.provider}
                        className="text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleSaveAiCredential}
              className="space-y-4 rounded-xl border border-stone-200/80 bg-white p-4"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ai-provider-select">Chọn AI Provider</Label>
                  <Select
                    id="ai-provider-select"
                    value={aiProvider}
                    onChange={(e) =>
                      handleProviderChange(e.target.value as AIProviderId)
                    }
                  >
                    <option value="openai">OpenAI (GPT-4.1 / GPT-4o)</option>
                    <option value="anthropic">Anthropic Claude</option>
                    <option value="gemini">Google Gemini</option>
                    <option value="custom_openai">
                      OpenAI-Compatible (Groq / OpenRouter / Self-hosted)
                    </option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ai-model-input">Model mặc định</Label>
                  <Input
                    id="ai-model-input"
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ai-apikey-input">API Key</Label>
                  <Input
                    id="ai-apikey-input"
                    type="password"
                    value={aiApiKey}
                    onChange={(e) => setAiApiKey(e.target.value)}
                    placeholder={
                      integrationsData?.catalog?.[aiProvider]?.keyPlaceholder ??
                      "sk-..."
                    }
                    autoComplete="off"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ai-baseurl-input">API Base URL</Label>
                  <Input
                    id="ai-baseurl-input"
                    type="url"
                    value={aiBaseUrl}
                    onChange={(e) => setAiBaseUrl(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <p className="text-xs text-zinc-500">
                  {integrationsData?.catalog?.[aiProvider]?.description}
                </p>
                <Button id="save-ai-key-btn" type="submit" disabled={savingAi}>
                  {savingAi ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Lưu &amp; Mã hóa Key
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* 6. Content Approval & Auto-Publish Guardrails (Admin Only) */}
      {isAdmin && (
        <Card id="guardrails">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-zinc-600" />
              6. Chính sách Kiểm duyệt &amp; Giới hạn Auto-Publish (Page này)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveGuardrails} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3.5 hover:bg-stone-50/70">
                  <input
                    id="toggle-require-approval"
                    type="checkbox"
                    checked={requireApprovalForAi}
                    onChange={(e) => setRequireApprovalForAi(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded accent-zinc-900"
                  />
                  <div>
                    <div className="text-sm font-medium text-zinc-900">
                      Bắt buộc duyệt bài AI trước khi đăng
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-500">
                      Mọi bài AI mới tạo luôn vào Pending Approval / Draft.
                    </div>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3.5 hover:bg-stone-50/70">
                  <input
                    id="toggle-auto-publish"
                    type="checkbox"
                    checked={autoPublishEnabled}
                    onChange={(e) => setAutoPublishEnabled(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded accent-zinc-900"
                  />
                  <div>
                    <div className="flex items-center gap-2 text-sm font-medium text-zinc-900">
                      <span>Cho phép Auto-Publish theo lịch</span>
                      <Badge
                        variant={autoPublishEnabled ? "warning" : "secondary"}
                      >
                        {autoPublishEnabled ? "BẬT" : "TẮT"}
                      </Badge>
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-500">
                      Chỉ đăng bài đã Approved trong hạn mức ngày &amp; khung giờ.
                    </div>
                  </div>
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="daily-limit-input">Tối đa (bài / ngày)</Label>
                  <Input
                    id="daily-limit-input"
                    type="number"
                    min={1}
                    max={50}
                    value={autoPublishDailyLimit}
                    onChange={(e) =>
                      setAutoPublishDailyLimit(Number(e.target.value))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="window-start-input">Khung giờ bắt đầu</Label>
                  <Input
                    id="window-start-input"
                    type="time"
                    value={autoPublishWindowStart}
                    onChange={(e) => setAutoPublishWindowStart(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="window-end-input">Khung giờ kết thúc</Label>
                  <Input
                    id="window-end-input"
                    type="time"
                    value={autoPublishWindowEnd}
                    onChange={(e) => setAutoPublishWindowEnd(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex justify-end border-t border-stone-100 pt-4">
                <Button
                  id="save-guardrails-btn"
                  type="submit"
                  disabled={savingGuardrails}
                >
                  {savingGuardrails ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Lưu chính sách kiểm duyệt
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* 7. System Health */}
      <Card id="system-health">
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-zinc-600" />
              Chẩn đoán hạ tầng (System Health)
            </CardTitle>
          </div>
          <Button
            id="recheck-health-btn"
            variant="outline"
            size="sm"
            onClick={loadAll}
            disabled={loading}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Kiểm tra lại
          </Button>
        </CardHeader>
        <CardContent>
          {health ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-stone-200 p-3.5">
                <div className="text-xs text-zinc-500">PostgreSQL</div>
                <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
                  {health.services.database.connected ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-red-600" />
                  )}
                  {health.services.database.connected
                    ? `Online (${health.services.database.latencyMs}ms)`
                    : "Offline"}
                </div>
              </div>
              <div className="rounded-lg border border-stone-200 p-3.5">
                <div className="text-xs text-zinc-500">Schema Tables</div>
                <div className="mt-1 font-mono text-sm font-semibold text-zinc-900">
                  {health.services.database.tablesReady} /{" "}
                  {health.services.database.tablesExpected} bảng
                </div>
              </div>
              <div className="rounded-lg border border-stone-200 p-3.5">
                <div className="text-xs text-zinc-500">Secret Vault</div>
                <div className="mt-1 text-sm font-semibold text-zinc-900">
                  {health.services.encryption.configured
                    ? health.services.encryption.algorithm
                    : "Chưa cấu hình"}
                </div>
              </div>
              <div className="rounded-lg border border-stone-200 p-3.5">
                <div className="text-xs text-zinc-500">Trạng thái</div>
                <div className="mt-1">
                  <Badge
                    variant={
                      health.status === "healthy" ? "success" : "warning"
                    }
                  >
                    {health.status.toUpperCase()}
                  </Badge>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-20 animate-pulse rounded-lg bg-stone-100" />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-xl border border-stone-200 bg-white" />
      }
    >
      <SettingsContent />
    </React.Suspense>
  );
}
