import json
AB=json.load(open('consumer_build/abstract.json'))
for k in list(AB)[:8]:
 print(k,AB[k])
print('total',len(AB),'nonempty',sum(1 for v in AB.values() if v))
