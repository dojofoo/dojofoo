import { publishedCourses } from "../../../courses/catalog";
import type { Course } from "./app";

// Hosted archives include binary assets and have no GitHub text snapshot.
export const hostedCourses: Course[] = publishedCourses.map(course => ({
  ...course, katas: [], hash: null, files: null,
}));
