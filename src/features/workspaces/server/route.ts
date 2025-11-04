import { z } from "zod";
import { Hono } from "hono";
import { ID, Query, AppwriteException, Permission, Role  } from "node-appwrite";
import { zValidator } from "@hono/zod-validator";
import { endOfMonth, startOfMonth, subMonths } from "date-fns";
import { StatusCode } from "hono/utils/http-status"; // <-- ADD THIS IMPORT

import { MemberRole } from "@/features/members/types";
import { TaskStatus } from "@/features/tasks/types";
import { getMember } from "@/features/members/utils";

import { generateInviteCode } from "@/lib/utils";
import { sessionMiddleware } from "@/lib/session-middleware";
import { DATABASE_ID, IMAGES_BUCKET_ID, MEMBERS_ID, TASKS_ID, WORKSPACES_ID } from "@/config";

import { Workspace } from "../types";
import { createWorkspaceSchema, updateWorkspaceSchema } from "../schemas";

const app = new Hono()
  .get("/", sessionMiddleware, async (c) => {
    try {
      const user = c.get("user");
      const databases = c.get("databases");

      const members = await databases.listDocuments(
        DATABASE_ID,
        MEMBERS_ID,
        [Query.equal("userId", user.$id)]
      );

      if (members.total === 0) {
        return c.json({ data: { documents: [], total: 0 } });
      }

      const workspaceIds = members.documents.map((member) => member.workspaceId);

      const workspaces = await databases.listDocuments(
        DATABASE_ID,
        WORKSPACES_ID,
        [
          Query.orderDesc("$createdAt"),
          Query.contains("$id", workspaceIds)
        ],
      );

      return c.json({ data: workspaces });
    } catch (error) {
      console.error("Error fetching workspaces:", error);
      return c.json({ error: "Failed to fetch workspaces" }, 500);
    }
  })
  .get(
    "/:workspaceId",
    sessionMiddleware,
    async (c) => {
      try {
        const user = c.get("user");
        const databases = c.get("databases");
        const { workspaceId } = c.req.param();

        const member = await getMember({
          databases,
          workspaceId,
          userId: user.$id,
        });

        if (!member) {
          return c.json({ error: "Unauthorized" }, 401);
        }

        const workspace = await databases.getDocument<Workspace>(
          DATABASE_ID,
          WORKSPACES_ID,
          workspaceId,
        );

        return c.json({ data: workspace });
      } catch (error) {
        console.error("Error fetching workspace details:", error);
        return c.json({ error: "Failed to fetch workspace details" }, 500);
      }
    }
  )
  .get(
    "/:workspaceId/info",
    sessionMiddleware,
    async (c) => {
      try {
        const databases = c.get("databases");
        const { workspaceId } = c.req.param();

        const workspace = await databases.getDocument<Workspace>(
          DATABASE_ID,
          WORKSPACES_ID,
          workspaceId,
        );
        
        return c.json({ 
          data: { 
            $id: workspace.$id, 
            name: workspace.name, 
            imageId: workspace.imageId
          } 
        });
      } catch (error) {
        console.error("Error fetching workspace info:", error);
        return c.json({ error: "Failed to fetch workspace info" }, 500);
      }
    }
  )
  .post(
    "/",
    zValidator("form", createWorkspaceSchema),
    sessionMiddleware,
    async (c) => {
      try {
        const databases = c.get("databases");
        const storage = c.get("storage");
        const user = c.get("user");

        const { name, image } = c.req.valid("form");

        let imageFileId: string | undefined;

        if (image instanceof File) {
          const file = await storage.createFile(
            IMAGES_BUCKET_ID,
            ID.unique(),
            image,
            [
              Permission.read(Role.any()), // CORRECTED PERMISSION
            ]
          );
          imageFileId = file.$id;
        }

        const workspace = await databases.createDocument(
          DATABASE_ID,
          WORKSPACES_ID,
          ID.unique(),
          {
            name,
            userId: user.$id,
            imageId: imageFileId, 
            inviteCode: generateInviteCode(6),
          },
        );

        await databases.createDocument(
          DATABASE_ID,
          MEMBERS_ID,
          ID.unique(),
          {
            userId: user.$id,
            workspaceId: workspace.$id,
            role: MemberRole.ADMIN,
          },
        );

        return c.json({ data: workspace }, 201);
      } catch (error) {
        if (error instanceof AppwriteException) {
          // --- FIX APPLIED HERE ---
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error creating workspace:", error);
        return c.json({ error: "Failed to create workspace" }, 500);
      }
    }
  )
  .patch(
    "/:workspaceId",
    sessionMiddleware,
    zValidator("form", updateWorkspaceSchema),
    async (c) => {
      try {
        const databases = c.get("databases");
        const storage = c.get("storage");
        const user = c.get("user");

        const { workspaceId } = c.req.param();
        const { name, image } = c.req.valid("form");

        const member = await getMember({
          databases,
          workspaceId,
          userId: user.$id,
        });

        if (!member || member.role !== MemberRole.ADMIN) {
          return c.json({ error: "Unauthorized" }, 401);
        }

        let imageFileId: string | undefined;

        if (image instanceof File) {
          const file = await storage.createFile(
            IMAGES_BUCKET_ID,
            ID.unique(),
            image,
            [
              Permission.read(Role.any()), // ADDED PERMISSION FOR CONSISTENCY
            ]
          );
          imageFileId = file.$id;
        } else {
          imageFileId = image;
        } 

        const workspace = await databases.updateDocument(
          DATABASE_ID,
          WORKSPACES_ID,
          workspaceId,
          {
            name,
            imageId: imageFileId 
          }
        );

        return c.json({ data: workspace });
      } catch (error) {
        if (error instanceof AppwriteException) {
          // --- FIX APPLIED HERE ---
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error updating workspace:", error);
        return c.json({ error: "Failed to update workspace" }, 500);
      }
    }
  )
  .delete(
    "/:workspaceId",
    sessionMiddleware,
    async (c) => {
      try {
        const databases = c.get("databases");
        const user = c.get("user");
        const { workspaceId } = c.req.param();

        const member = await getMember({
          databases,
          workspaceId,
          userId: user.$id,
        });

        if (!member || member.role !== MemberRole.ADMIN) {
          return c.json({ error: "Unauthorized" }, 401);
        }

        await databases.deleteDocument(
          DATABASE_ID,
          WORKSPACES_ID,
          workspaceId,
        );

        return c.json({ data: { $id: workspaceId } });
      } catch (error) {
        if (error instanceof AppwriteException) {
          // --- FIX APPLIED HERE ---
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error deleting workspace:", error);
        return c.json({ error: "Failed to delete workspace" }, 500);
      }
    }
  )
  .post(
    "/:workspaceId/reset-invite-code",
    sessionMiddleware,
    async (c) => {
      try {
        const databases = c.get("databases");
        const user = c.get("user");
        const { workspaceId } = c.req.param();

        const member = await getMember({
          databases,
          workspaceId,
          userId: user.$id,
        });

        if (!member || member.role !== MemberRole.ADMIN) {
          return c.json({ error: "Unauthorized" }, 401);
        }

        const workspace = await databases.updateDocument(
          DATABASE_ID,
          WORKSPACES_ID,
          workspaceId,
          {
            inviteCode: generateInviteCode(6),
          },
        );

        return c.json({ data: workspace });
      } catch (error) {
        if (error instanceof AppwriteException) {
          // --- FIX APPLIED HERE ---
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error resetting invite code:", error);
        return c.json({ error: "Failed to reset invite code" }, 500);
      }
    }
  )
  .post(
    "/:workspaceId/join",
    sessionMiddleware,
    zValidator("json", z.object({ code: z.string() })),
    async (c) => {
      try {
        const { workspaceId } = c.req.param();
        const { code } = c.req.valid("json");

        const databases = c.get("databases");
        const user = c.get("user");

        const member = await getMember({
          databases,
          workspaceId,
          userId: user.$id,
        });

        if (member) {
          return c.json({ error: "Already a member" }, 400);
        }

        const workspace = await databases.getDocument<Workspace>(
          DATABASE_ID,
          WORKSPACES_ID,
          workspaceId
        );

        if (workspace.inviteCode !== code) {
          return c.json({ error: "Invalid invite code" }, 400);
        }

        await databases.createDocument(
          DATABASE_ID,
          MEMBERS_ID,
          ID.unique(),
          {
            workspaceId,
            userId: user.$id,
            role: MemberRole.MEMBER,
          },
        );

        return c.json({ data: workspace });
      } catch (error) {
        if (error instanceof AppwriteException) {
          // --- FIX APPLIED HERE ---
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error joining workspace:", error);
        return c.json({ error: "Failed to join workspace" }, 500);
      }
    }
  )
  .get(
    "/:workspaceId/analytics",
    sessionMiddleware,
    async (c) => {
      try {
        const databases = c.get("databases");
        const user = c.get("user");
        const { workspaceId } = c.req.param();

        const member = await getMember({
          databases,
          workspaceId,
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
        
        // This is a much more efficient way to run multiple async queries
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
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("workspaceId", workspaceId), Query.greaterThanEqual("$createdAt", thisMonthStart.toISOString()), Query.lessThanEqual("$createdAt", thisMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("workspaceId", workspaceId), Query.greaterThanEqual("$createdAt", lastMonthStart.toISOString()), Query.lessThanEqual("$createdAt", lastMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("workspaceId", workspaceId), Query.equal("assigneeId", member.$id), Query.greaterThanEqual("$createdAt", thisMonthStart.toISOString()), Query.lessThanEqual("$createdAt", thisMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("workspaceId", workspaceId), Query.equal("assigneeId", member.$id), Query.greaterThanEqual("$createdAt", lastMonthStart.toISOString()), Query.lessThanEqual("$createdAt", lastMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("workspaceId", workspaceId), Query.notEqual("status", TaskStatus.DONE), Query.greaterThanEqual("$createdAt", thisMonthStart.toISOString()), Query.lessThanEqual("$createdAt", thisMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("workspaceId", workspaceId), Query.notEqual("status", TaskStatus.DONE), Query.greaterThanEqual("$createdAt", lastMonthStart.toISOString()), Query.lessThanEqual("$createdAt", lastMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("workspaceId", workspaceId), Query.equal("status", TaskStatus.DONE), Query.greaterThanEqual("$createdAt", thisMonthStart.toISOString()), Query.lessThanEqual("$createdAt", thisMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("workspaceId", workspaceId), Query.equal("status", TaskStatus.DONE), Query.greaterThanEqual("$createdAt", lastMonthStart.toISOString()), Query.lessThanEqual("$createdAt", lastMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("workspaceId", workspaceId), Query.notEqual("status", TaskStatus.DONE), Query.lessThan("dueDate", now.toISOString()), Query.greaterThanEqual("$createdAt", thisMonthStart.toISOString()), Query.lessThanEqual("$createdAt", thisMonthEnd.toISOString())]),
          databases.listDocuments(DATABASE_ID, TASKS_ID, [Query.equal("workspaceId", workspaceId), Query.notEqual("status", TaskStatus.DONE), Query.lessThan("dueDate", now.toISOString()), Query.greaterThanEqual("$createdAt", lastMonthStart.toISOString()), Query.lessThanEqual("$createdAt", lastMonthEnd.toISOString())]),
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
          // --- FIX APPLIED HERE ---
          c.status(error.code as StatusCode);
          return c.json({ error: error.message });
        }
        console.error("Error fetching analytics:", error);
        return c.json({ error: "Failed to fetch analytics" }, 500);
      }
    }
  );

export default app;