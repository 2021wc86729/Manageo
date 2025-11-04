import { z } from "zod";
import { Hono } from "hono";
import { ID, Query, AppwriteException, Permission, Role  } from "node-appwrite"; // <-- Added AppwriteException
import { zValidator } from "@hono/zod-validator";
import { endOfMonth, startOfMonth, subMonths } from "date-fns";
import { StatusCode } from "hono/utils/http-status"; // <-- Added StatusCode

import { TaskStatus } from "@/features/tasks/types";
import { getMember } from "@/features/members/utils";

import { DATABASE_ID, IMAGES_BUCKET_ID, PROJECTS_ID, TASKS_ID } from "@/config";
import { sessionMiddleware } from "@/lib/session-middleware";

import { createProjectSchema, updateProjectSchema } from "../schemas";

import { Project } from "../types";

const app = new Hono()
  .post(
    "/",
    sessionMiddleware,
    zValidator("form", createProjectSchema),
    async (c) => {
      try {
        const databases = c.get("databases");
        const storage = c.get("storage");
        const user = c.get("user");

        const { name, image, workspaceId } = c.req.valid("form");

        const member = await getMember({
          databases,
          workspaceId,
          userId: user.$id
        });

        if (!member) {
          return c.json({ error: "Unauthorized" }, 401);
        }

        let imageFileId: string | undefined;

        if (image instanceof File) {
          const file = await storage.createFile(
            IMAGES_BUCKET_ID,
            ID.unique(),
            image,
            [
              Permission.read(Role.users()),
            ]
          );
          // --- FIX: Store the file ID, do not get a preview ---
          imageFileId = file.$id;
        }

        const project = await databases.createDocument(
          DATABASE_ID,
          PROJECTS_ID,
          ID.unique(),
          {
            name,
            // --- FIX: Store the ID in the 'imageId' field ---
            imageId: imageFileId, 
            workspaceId
          },
        );

        return c.json({ data: project }, 201);
      } catch (error) {
        if (error instanceof AppwriteException) {
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error creating project:", error);
        return c.json({ error: "Failed to create project" }, 500);
      }
    }
  )
  .get(
    "/",
    sessionMiddleware,
    zValidator("query", z.object({ workspaceId: z.string() })),
    async (c) => {
      try {
        const user = c.get("user");
        const databases = c.get("databases");
        const { workspaceId } = c.req.valid("query");

        if (!workspaceId) {
          return c.json({ error: "Missing workspaceId" }, 400);
        }

        const member = await getMember({
          databases,
          workspaceId,
          userId: user.$id,
        });

        if (!member) {
          return c.json({ error: "Unauthorized" }, 401);
        }

        const projects = await databases.listDocuments<Project>(
          DATABASE_ID,
          PROJECTS_ID,
          [
            Query.equal("workspaceId", workspaceId),
            Query.orderDesc("$createdAt"),
          ],
        );

        return c.json({ data: projects });
      } catch (error) {
        if (error instanceof AppwriteException) {
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error listing projects:", error);
        return c.json({ error: "Failed to list projects" }, 500);
      }
    }
  )
  .get(
    "/:projectId",
    sessionMiddleware,
    async (c) => {
      try {
        const user = c.get("user");
        const databases = c.get("databases");
        const { projectId } = c.req.param();

        const project = await databases.getDocument<Project>(
          DATABASE_ID,
          PROJECTS_ID,
          projectId,
        );

        const member = await getMember({
          databases,
          workspaceId: project.workspaceId,
          userId: user.$id,
        });

        if (!member) {
          return c.json({ error: "Unauthorized" }, 401);
        }

        return c.json({ data: project });
      } catch (error) {
        if (error instanceof AppwriteException) {
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error getting project:", error);
        return c.json({ error: "Failed to get project" }, 500);
      }
    }
  )
  .patch(
    "/:projectId",
    sessionMiddleware,
    zValidator("form", updateProjectSchema),
    async (c) => {
      try {
        const databases = c.get("databases");
        const storage = c.get("storage");
        const user = c.get("user");

        const { projectId } = c.req.param();
        const { name, image } = c.req.valid("form");

        const existingProject = await databases.getDocument<Project>(
          DATABASE_ID,
          PROJECTS_ID,
          projectId,
        );

        const member = await getMember({
          databases,
          workspaceId: existingProject.workspaceId,
          userId: user.$id,
        });

        if (!member) {
          return c.json({ error: "Unauthorized" }, 401);
        }

        let imageFileId: string | undefined;

        if (image instanceof File) {
          const file = await storage.createFile(
            IMAGES_BUCKET_ID,
            ID.unique(),
            image,
          );
          // --- FIX: Store the file ID, do not get a preview ---
          imageFileId = file.$id;
        } else {
          imageFileId = image; // Assumes the string passed is an existing file ID
        } 

        const project = await databases.updateDocument(
          DATABASE_ID,
          PROJECTS_ID,
          projectId,
          {
            name,
            // --- FIX: Store the ID in the 'imageId' field ---
            imageId: imageFileId
          }
        );

        return c.json({ data: project });
      } catch (error) {
        if (error instanceof AppwriteException) {
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error updating project:", error);
        return c.json({ error: "Failed to update project" }, 500);
      }
    }
  )
  .delete(
    "/:projectId",
    sessionMiddleware,
    async (c) => {
      try {
        const databases = c.get("databases");
        const user = c.get("user");

        const { projectId } = c.req.param();

        const existingProject = await databases.getDocument<Project>(
          DATABASE_ID,
          PROJECTS_ID,
          projectId,
        );

        const member = await getMember({
          databases,
          workspaceId: existingProject.workspaceId,
          userId: user.$id,
        });

        if (!member) {
          return c.json({ error: "Unauthorized" }, 401);
        }

        await databases.deleteDocument(
          DATABASE_ID,
          PROJECTS_ID,
          projectId,
        );

        return c.json({ data: { $id: existingProject.$id } });
      } catch (error) {
        if (error instanceof AppwriteException) {
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error deleting project:", error);
        return c.json({ error: "Failed to delete project" }, 500);
      }
    }
  )
  .get(
    "/:projectId/analytics",
    sessionMiddleware,
    async (c) => {
      try {
        const databases = c.get("databases");
        const user = c.get("user");
        const { projectId } = c.req.param();

        const project = await databases.getDocument<Project>(
          DATABASE_ID,
          PROJECTS_ID,
          projectId
        );

        const member = await getMember({
          databases,
          workspaceId: project.workspaceId,
          userId: user.$id,
        });

        if (!member) {
          return c.json({ error: "Unauthorized" }, 401);
        }

        const now = new Date();
        const thisMonthStart = startOfMonth(now);
        const thisMonthEnd = endOfMonth(now);
        const lastMonthStart = startOfMonth(subMonths(now, 1));
        const lastMonthEnd = endOfMonth(subMonths(now, 1));

        // Using Promise.all for better performance
        const [
          thisMonthTasks,
          lastMonthTasks,
          thisMonthAssignedTasks,
          lastMonthAssignedTasks,
          thisMonthIncompleteTasks,
          lastMonthIncompleteTasks,
          thisMonthCompletedTasks,
          lastMonthCompletedTasks,
          thisMonthOverdueTasks,
          lastMonthOverdueTasks,
        ] = await Promise.all([
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("projectId", projectId), Query.greaterThanEqual("$createdAt", thisMonthStart.toISOString()), Query.lessThanEqual("$createdAt", thisMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("projectId", projectId), Query.greaterThanEqual("$createdAt", lastMonthStart.toISOString()), Query.lessThanEqual("$createdAt", lastMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("projectId", projectId), Query.equal("assigneeId", member.$id), Query.greaterThanEqual("$createdAt", thisMonthStart.toISOString()), Query.lessThanEqual("$createdAt", thisMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("projectId", projectId), Query.equal("assigneeId", member.$id), Query.greaterThanEqual("$createdAt", lastMonthStart.toISOString()), Query.lessThanEqual("$createdAt", lastMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("projectId", projectId), Query.notEqual("status", TaskStatus.DONE), Query.greaterThanEqual("$createdAt", thisMonthStart.toISOString()), Query.lessThanEqual("$createdAt", thisMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("projectId", projectId), Query.notEqual("status", TaskStatus.DONE), Query.greaterThanEqual("$createdAt", lastMonthStart.toISOString()), Query.lessThanEqual("$createdAt", lastMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("projectId", projectId), Query.equal("status", TaskStatus.DONE), Query.greaterThanEqual("$createdAt", thisMonthStart.toISOString()), Query.lessThanEqual("$createdAt", thisMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("projectId", projectId), Query.equal("status", TaskStatus.DONE), Query.greaterThanEqual("$createdAt", lastMonthStart.toISOString()), Query.lessThanEqual("$createdAt", lastMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("projectId", projectId), Query.notEqual("status", TaskStatus.DONE), Query.lessThan("dueDate", now.toISOString()), Query.greaterThanEqual("$createdAt", thisMonthStart.toISOString()), Query.lessThanEqual("$createdAt", thisMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("projectId", projectId), Query.notEqual("status", TaskStatus.DONE), Query.lessThan("dueDate", now.toISOString()), Query.greaterThanEqual("$createdAt", lastMonthStart.toISOString()), Query.lessThanEqual("$createdAt", lastMonthEnd.toISOString())]),
        ]);
        
        const taskCount = thisMonthTasks.total;
        const taskDifference = taskCount - lastMonthTasks.total;
        const assignedTaskCount = thisMonthAssignedTasks.total;
        const assignedTaskDifference = assignedTaskCount - lastMonthAssignedTasks.total;
        const incompleteTaskCount = thisMonthIncompleteTasks.total;
        const incompleteTaskDifference = incompleteTaskCount - lastMonthIncompleteTasks.total;
        const completedTaskCount = thisMonthCompletedTasks.total;
        const completedTaskDifference = completedTaskCount - lastMonthCompletedTasks.total;
        const overdueTaskCount = thisMonthOverdueTasks.total;
        const overdueTaskDifference = overdueTaskCount - lastMonthOverdueTasks.total;

        return c.json({
          data: {
            taskCount,
            taskDifference,
            assignedTaskCount,
            assignedTaskDifference,
            completedTaskCount,
            completedTaskDifference,
            incompleteTaskCount,
            incompleteTaskDifference,
            overdueTaskCount,
            overdueTaskDifference,
          },
        });
      } catch (error) {
        if (error instanceof AppwriteException) {
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error fetching project analytics:", error);
        return c.json({ error: "Failed to fetch project analytics" }, 500);
      }
    }
  );

export default app;