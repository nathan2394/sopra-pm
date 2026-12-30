import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

const TOKEN_KEY = "sopra_pm_token";
const USER_KEY = "sopra_pm_user";

export const getToken = () => localStorage.getItem(TOKEN_KEY) || "";
export const setToken = (t) => {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
};
export const clearSession = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
};

const client = axios.create({
  baseURL: API,
  headers: { "Content-Type": "application/json" },
});

client.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  (res) => res,
  (err) => {
    const isLoginCall = err?.config?.url?.includes("/auth/login");
    if (err?.response?.status === 401 && !isLoginCall) {
      clearSession();
      if (!window.location.pathname.startsWith("/login")) {
        window.location.href = "/login";
      }
    }
    return Promise.reject(err);
  },
);

// Auth
export const login = (email, password) =>
  client.post("/auth/login", { email, password }).then((r) => r.data);
export const fetchMe = () => client.get("/auth/me").then((r) => r.data);
// Daftar user eksternal. Pakai axios langsung agar tidak membawa token internal.
export const registerExternal = (data) =>
  axios.post(`${API}/external/register`, data).then((r) => r.data);

// Team
export const fetchTeam = () => client.get("/team").then((r) => r.data);
export const createTeamMember = (data) =>
  client.post("/team", data).then((r) => r.data);
export const updateTeamMember = (id, data) =>
  client.patch(`/team/${id}`, data).then((r) => r.data);
export const deleteTeamMember = (id) =>
  client.delete(`/team/${id}`).then((r) => r.data);

// Sprints
export const fetchSprints = (params = {}) =>
  client.get("/sprints", { params }).then((r) => r.data);
export const createSprint = (data) =>
  client.post("/sprints", data).then((r) => r.data);
export const updateSprint = (id, data) =>
  client.patch(`/sprints/${id}`, data).then((r) => r.data);
export const deleteSprint = (id) =>
  client.delete(`/sprints/${id}`).then((r) => r.data);

// Activity / Comments
export const fetchActivity = (itemId) =>
  client.get(`/backlog/${itemId}/activity`).then((r) => r.data);
export const createComment = (itemId, data) =>
  client.post(`/backlog/${itemId}/comments`, data).then((r) => r.data);
export const deleteActivity = (activityId) =>
  client.delete(`/activity/${activityId}`).then((r) => r.data);

// Backlog
export const fetchBacklog = (params = {}) =>
  client.get("/backlog", { params }).then((r) => r.data);
export const fetchNextWbRef = (projectId) =>
  client
    .get("/backlog/next-ref", {
      params: projectId ? { project_id: projectId } : {},
    })
    .then((r) => r.data.wb_ref);
export const createBacklogItem = (data) =>
  client.post("/backlog", data).then((r) => r.data);
export const updateBacklogItem = (id, data, actorId) =>
  client
    .patch(`/backlog/${id}`, data, {
      params: actorId ? { actor_id: actorId } : {},
    })
    .then((r) => r.data);
export const deleteBacklogItem = (id) =>
  client.delete(`/backlog/${id}`).then((r) => r.data);

// Attachments (images + PDFs, several per backlog item)
export const attachmentUrl = (attachmentId) =>
  `${API}/attachments/${attachmentId}`;
export const fetchAttachments = (itemId) =>
  client.get(`/backlog/${itemId}/attachments`).then((r) => r.data);
export const uploadAttachments = (itemId, files, actorId) => {
  const body = new FormData();
  Array.from(files).forEach((f) =>
    body.append("files", f, f.name || "pasted.png"),
  );
  return client
    .post(`/backlog/${itemId}/attachments`, body, {
      headers: { "Content-Type": "multipart/form-data" },
      params: actorId ? { actor_id: actorId } : {},
    })
    .then((r) => r.data);
};
// /api/attachments/{id} needs the bearer token, and <img src> cannot send one —
// so pull the bytes through the authenticated client and hand back an object URL.
// Callers must revoke it when they are done with it.
export const fetchAttachmentObjectUrl = (attachmentId) =>
  client
    .get(`/attachments/${attachmentId}`, { responseType: "blob" })
    .then((r) => URL.createObjectURL(r.data));
export const deleteAttachment = (attachmentId) =>
  client.delete(`/attachments/${attachmentId}`).then((r) => r.data);

// Lampiran on a QA temuan. Same contract as the backlog ones above, over
// dbo.QaFindingAttachments; the rows come back with the finding id in item_id.
export const fetchQaAttachments = (findingId) =>
  client.get(`/qa-findings/${findingId}/attachments`).then((r) => r.data);
export const uploadQaAttachments = (findingId, files, actorId) => {
  const body = new FormData();
  Array.from(files).forEach((f) =>
    body.append("files", f, f.name || "pasted.png"),
  );
  return client
    .post(`/qa-findings/${findingId}/attachments`, body, {
      headers: { "Content-Type": "multipart/form-data" },
      params: actorId ? { actor_id: actorId } : {},
    })
    .then((r) => r.data);
};
export const fetchQaAttachmentObjectUrl = (attachmentId) =>
  client
    .get(`/qa-attachments/${attachmentId}`, { responseType: "blob" })
    .then((r) => URL.createObjectURL(r.data));
export const deleteQaAttachment = (attachmentId) =>
  client.delete(`/qa-attachments/${attachmentId}`).then((r) => r.data);

// Sprint commitment metrics (capacity vs committed vs done, carry-over)
export const fetchSprintMetrics = (sprintId) =>
  client.get(`/sprints/${sprintId}/metrics`).then((r) => r.data);
export const carryOverItems = (sprintId, itemIds, targetSprintId) =>
  client
    .post(`/sprints/${sprintId}/carry-over`, {
      item_ids: itemIds,
      target_sprint_id: targetSprintId ?? null,
    })
    .then((r) => r.data);

// Support requests raised off blocked tasks
export const fetchSupports = (params = {}) =>
  client.get("/supports", { params }).then((r) => r.data);
export const requestSupport = (taskId, data) =>
  client.post(`/tasks/${taskId}/support`, data).then((r) => r.data);
export const updateSupport = (supportId, status) =>
  client.patch(`/supports/${supportId}`, { status }).then((r) => r.data);

// Data-quality report
export const fetchDataIntegrity = () =>
  client.get("/admin/data-integrity").then((r) => r.data);

// Management roll-up for a period
export const fetchWeeklyInsight = (from, to) =>
  client.get("/insights/weekly", { params: { from, to } }).then((r) => r.data);

// Tasks (the work items under a backlog entry)
export const fetchDailyTasks = (params = {}) =>
  client.get("/tasks/daily", { params }).then((r) => r.data);
export const fetchTasks = (itemId) =>
  client.get(`/backlog/${itemId}/tasks`).then((r) => r.data);
export const createTask = (itemId, data) =>
  client.post(`/backlog/${itemId}/tasks`, data).then((r) => r.data);
export const updateTask = (taskId, data) =>
  client.patch(`/tasks/${taskId}`, data).then((r) => r.data);
export const deleteTask = (taskId) =>
  client.delete(`/tasks/${taskId}`).then((r) => r.data);

// Projects
// Weekly Presenter: who presented which project in which week, and the
// recording. Also the source of the videos on the weekly dashboard.
export const fetchPresentations = (params = {}) =>
  client.get("/presentations", { params }).then((r) => r.data);
export const createPresentation = (data) =>
  client.post("/presentations", data).then((r) => r.data);
export const updatePresentation = (id, data) =>
  client.patch(`/presentations/${id}`, data).then((r) => r.data);
export const deletePresentation = (id) =>
  client.delete(`/presentations/${id}`).then((r) => r.data);

// Owner comments on a weekly recording. The thread is one level deep: a note
// and the presenter's answers to it.
export const fetchPresentationComments = (presentationId) =>
  client.get(`/presentations/${presentationId}/comments`).then((r) => r.data);
export const fetchPresentationCommentCounts = (week) =>
  client
    .get("/presentations/comment-counts", { params: { week } })
    .then((r) => r.data);
export const createPresentationComment = (presentationId, data) =>
  client
    .post(`/presentations/${presentationId}/comments`, data)
    .then((r) => r.data);
export const updatePresentationComment = (commentId, data) =>
  client.patch(`/presentation-comments/${commentId}`, data).then((r) => r.data);
export const deletePresentationComment = (commentId) =>
  client.delete(`/presentation-comments/${commentId}`).then((r) => r.data);

// Q&A the presenter files with a recording. The save replaces the whole list,
// so an omitted row is a deleted row.
export const fetchPresentationQa = (presentationId) =>
  client.get(`/presentations/${presentationId}/qa`).then((r) => r.data);
export const savePresentationQa = (presentationId, items) =>
  client
    .put(`/presentations/${presentationId}/qa`, { items })
    .then((r) => r.data);
// Answering from the dashboard; an empty answer puts the question back to open.
export const answerPresentationQa = (presentationId, qaId, answer) =>
  client
    .patch(`/presentations/${presentationId}/qa/${qaId}`, { answer })
    .then((r) => r.data);

export const fetchQaProjects = async () => {
  const [projects, access] = await Promise.all([
    fetchProjects(),
    client.get("/qa-access").then((r) => r.data),
  ]);
  if (!access.project_ids) return projects;
  return projects.filter((p) => access.project_ids.includes(p.id));
};
export const fetchProjects = () => client.get("/projects").then((r) => r.data);
export const createProject = (data) =>
  client.post("/projects", data).then((r) => r.data);
export const updateProject = (id, data) =>
  client.patch(`/projects/${id}`, data).then((r) => r.data);
export const deleteProject = (id) =>
  client.delete(`/projects/${id}`).then((r) => r.data);
// Akses user eksternal per proyek (khusus Super Admin dan PM)
export const fetchExternalUsers = () =>
  client.get("/external-users").then((r) => r.data);
export const fetchProjectExternalMembers = (projectId) =>
  client.get(`/projects/${projectId}/external-members`).then((r) => r.data);
export const saveProjectExternalMembers = (projectId, ids) =>
  client
    .put(`/projects/${projectId}/external-members`, { external_user_ids: ids })
    .then((r) => r.data);
export const updateExternalUser = (userId, data) =>
  client.patch(`/external-users/${userId}`, data).then((r) => r.data);
export const deleteExternalUser = (userId) =>
  client.delete(`/external-users/${userId}`).then((r) => r.data);
export const unlinkExternalTelegram = (userId) =>
  client.delete(`/external-users/${userId}/telegram`).then((r) => r.data);
// Ideas: usulan ide bulanan dari pelapor eksternal.
export const fetchIdeaPeriods = () =>
  client.get("/ideas/periods").then((r) => r.data);
export const fetchIdeaStats = (period) =>
  client.get("/ideas/stats", { params: { period } }).then((r) => r.data);
export const fetchIdeas = (period) =>
  client.get("/ideas", { params: { period } }).then((r) => r.data);
// Tanda shortlist dan catatan tim: { is_shortlisted?, team_note? }.
export const updateIdea = (id, data) =>
  client.patch(`/ideas/${id}`, data).then((r) => r.data);
export const fetchIdeaSummary = (period) =>
  client.get("/ideas/summaries", { params: { period } }).then((r) => r.data);
export const requestIdeaSummary = (period) =>
  client.post("/ideas/summaries/request", { period }).then((r) => r.data);
export const fetchProjectSummary = (id) =>
  client.get(`/projects/${id}/summary`).then((r) => r.data);

// QA findings across testing and production environments.
export const fetchQaFindings = (params = {}) =>
  client.get("/qa-findings", { params }).then((r) => r.data);
export const createQaFinding = (data) =>
  client.post("/qa-findings", data).then((r) => r.data);
export const updateQaFinding = (id, data) =>
  client.patch(`/qa-findings/${id}`, data).then((r) => r.data);
export const askReporter = (id, text) =>
  client.post(`/qa-findings/${id}/ask-reporter`, { text }).then((r) => r.data);
export const deleteQaFinding = (id) =>
  client.delete(`/qa-findings/${id}`).then((r) => r.data);
export const fetchQaPeriods = (params = {}) =>
  client.get("/qa-periods", { params }).then((r) => r.data);
export const createQaPeriod = (data) =>
  client.post("/qa-periods", data).then((r) => r.data);
export const closeQaPeriod = (id) =>
  client.post(`/qa-periods/${id}/close`).then((r) => r.data);

// Dashboard
export const fetchSummary = () =>
  client.get("/dashboard/summary").then((r) => r.data);
export const fetchQuarterly = () =>
  client.get("/dashboard/quarterly").then((r) => r.data);
export const fetchSprintVelocity = () =>
  client.get("/dashboard/sprint-velocity").then((r) => r.data);
export const fetchTeamWorkload = () =>
  client.get("/dashboard/team-workload").then((r) => r.data);

// Seed
export const seedData = (reset = false) =>
  client.post("/seed", null, { params: { reset } }).then((r) => r.data);

export default client;
