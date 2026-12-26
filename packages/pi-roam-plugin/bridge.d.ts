export * from "../uix.ts";
import type { CourseHost } from "@dojofoo/ui/hosted/transport";
export declare function HostedCourses(props: { host: CourseHost }): import("react").ReactElement;
export declare function courseArt(id: string, appearance?: { color?: string; hue?: number }): import("@dojofoo/uix/components/course-card").CourseArtwork;
