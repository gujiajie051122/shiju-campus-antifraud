import {modelRouter} from "@/lib/model-router";
import {knowledgeVersion,knowledgeChunks} from "@/lib/knowledge";
export async function GET(){const {configured}=modelRouter.status();return Response.json({dialogue:configured?"configured":"rules",knowledge:configured?"generation-configured":"retrieval",knowledgeVersion,knowledgeCount:knowledgeChunks.length,version:"0.3.2-mainline"},{headers:{"Cache-Control":"no-store"}});}
