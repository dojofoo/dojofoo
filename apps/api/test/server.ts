import { createCoursesApp } from "../src/app";
import { testCourseCatalog } from "./fixtures/catalog";
import { hostedCourses } from "../src/published-courses";

const port = Number.parseInt(process.env.PORT ?? "4311", 10);

createCoursesApp({ courses: [...testCourseCatalog, ...hostedCourses] }).listen(port);
