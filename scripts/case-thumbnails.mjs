import sharp from 'sharp';
import {mkdir} from 'node:fs/promises';
const posters=[
  [
    "job",
    "job-report.jpg"
  ],
  [
    "tutor",
    "tutor-student-id.jpg"
  ],
  [
    "face",
    "face-report.jpg"
  ],
  [
    "customer",
    "customer-report.jpg"
  ],
  [
    "rebate",
    "rebate-report.png"
  ],
  [
    "ticket",
    "ticket-report.jpg"
  ],
  [
    "invest",
    "invest-report.jpg"
  ],
  [
    "factory",
    "factory-report.jpg"
  ]
];
await mkdir('public/previews',{recursive:true});
for(const [id,name] of posters){
 await sharp('public/case-posters/'+name).resize({width:240,withoutEnlargement:true}).webp({quality:80}).toFile('public/previews/case-'+id+'.webp');
}
