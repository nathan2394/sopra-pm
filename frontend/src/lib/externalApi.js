import axios from "axios";
import { API } from "@/lib/api";

// Sesi user eksternal dipisah dari sesi internal.
const TOKEN_KEY = "sopra_ext_token";

export const getExternalToken = () => localStorage.getItem(TOKEN_KEY) || "";
export const clearExternalToken = () => localStorage.removeItem(TOKEN_KEY);

const client = axios.create({ baseURL: `${API}/external` });

client.interceptors.request.use((config) => {
  const token = getExternalToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  (res) => res,
  (err) => {
    const isLoginCall = err?.config?.url === "/login";
    if (err?.response?.status === 401 && !isLoginCall) {
      clearExternalToken();
      window.location.href = "/login";
    }
    return Promise.reject(err);
  },
);

export const externalLogin = (email, password) =>
  client.post("/login", { email, password }).then((r) => {
    localStorage.setItem(TOKEN_KEY, r.data.access_token);
    return r.data.user;
  });

export const fetchExternalMe = () => client.get("/me").then((r) => r.data);
export const fetchExternalProjects = () =>
  client.get("/projects").then((r) => r.data);
export const fetchExternalFindings = () =>
  client.get("/qa-findings").then((r) => r.data);
export const fetchExternalFinding = (id) =>
  client.get(`/qa-findings/${id}`).then((r) => r.data);
export const createExternalFinding = (data) =>
  client.post("/qa-findings", data).then((r) => r.data);

export const updateExternalFinding = (id, data) =>
  client.patch(`/qa-findings/${id}`, data).then((r) => r.data);

export const retestExternalFinding = (id, data) =>
  client.post(`/qa-findings/${id}/retest`, data).then((r) => r.data);

export const addExternalNote = (findingId, text) =>
  client.post(`/qa-findings/${findingId}/notes`, { text }).then((r) => r.data);

export const fetchExternalAttachments = (findingId) =>
  client.get(`/qa-findings/${findingId}/attachments`).then((r) => r.data);
export const uploadExternalAttachments = (findingId, files) => {
  const body = new FormData();
  files.forEach((f) => body.append("files", f, f.name || "pasted.png"));
  return client
    .post(`/qa-findings/${findingId}/attachments`, body)
    .then((r) => r.data);
};
export const fetchExternalAttachmentUrl = (attachmentId) =>
  client
    .get(`/qa-attachments/${attachmentId}`, { responseType: "blob" })
    .then((r) => URL.createObjectURL(r.data));
