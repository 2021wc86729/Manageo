// PASTE THIS ENTIRE CODE INTO:
// src/features/projects/api/use-create-project.ts

import { toast } from "sonner";
import { InferRequestType, InferResponseType } from "hono";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { client } from "@/lib/rpc";

// Use a more general type inference that works for both success and error responses
type ResponseType = InferResponseType<typeof client.api.projects.$post>;
// This correctly infers the expected input type for the mutation
type RequestType = InferRequestType<typeof client.api.projects.$post>;

export const useCreateProject = () => {
  // We keep queryClient here for the global invalidation, which is good practice.
  const queryClient = useQueryClient();

  const mutation = useMutation<
    ResponseType,
    Error,
    RequestType
  >({
    // The mutation function correctly receives the { form: ... } object
    mutationFn: async (variables) => {
    const response = await client.api.projects.$post(variables);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      
      // --- THIS IS THE FIX FOR THE 'any' ERROR ---
      // We define a more specific type for the error object we expect.
      const errorMessage = (errorData as { error?: string }).error || "Failed to create project";
      
      throw new Error(errorMessage);
    }

    return await response.json();
  },
    // This onSuccess handles the "global" side effects
    onSuccess: () => {
      toast.success("Project created");
      // This is a broad invalidation. The component will do a more specific one.
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    // This onError handles the "global" error toast
    onError: (error) => {
      toast.error(error.message);
    }
  });

  return mutation;
};