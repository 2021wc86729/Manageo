

import { Client, Account, Storage } from 'appwrite';

// These are your PUBLIC environment variables, safe for the browser
const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT!;
const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT!;

const client = new Client();

client
    .setEndpoint(endpoint)
    .setProject(projectId);

// Export instances of the services you need on the client-side
export const account = new Account(client);
export const storage = new Storage(client);

export default client;