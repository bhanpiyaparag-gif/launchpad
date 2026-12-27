self.addEventListener('push',event=>{
 const body=event.data?.text()||'Review your opportunity alerts'
 const deadline=body.includes('deadline')
 event.waitUntil(self.registration.showNotification(deadline?'Launchpad · Deadline reminder':'Launchpad',{
  body,tag:deadline?'launchpad-deadline':'launchpad-news',renotify:true,data:'./'
 }))
})
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.openWindow('./'))})
