export function parseCoursePath(parts: readonly string[]) {
  const [page, id, lesson] = parts;
  if (!parts.length) return "/";
  if ((page === "explore" || page === "me") && parts.length === 1) return "/" + page;
  if (!id || !/^[\w-][\w.-]*$/.test(id)) return undefined;
  if (page === "course" && parts.length === 2) return "/course/" + id;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) return undefined;
  if (page === "authoring" && parts.length === 2) return "/authoring/" + id;
  if (page === "learn" && parts.length === 2) return "/learn/" + id;
  // Existing trial links still open their lesson.
  if ((page === "learn" || page === "~trial") && parts.length === 3 && lesson && /^[\w-][\w.-]*$/.test(lesson))
    return "/learn/" + id + "/" + lesson;
  return undefined;
}
