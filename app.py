from flask import Flask,request,jsonify,send_from_directory
import json,pathlib,subprocess
P=pathlib.Path(__file__).parent; app=Flask(__name__)
app.config['MAX_CONTENT_LENGTH']=40*1024*1024

@app.errorhandler(413)
def report_too_large(_error):
 return jsonify(error='Mapped data exceeds 40 MB. Split the report by complete trips and preview each part.'),413

def check_access(command, payload=None):
 request_data = dict(command=command,token=request.cookies.get('tli_sqlite',''),input=payload)
 try:
  result=subprocess.run(['node','--env-file-if-exists=.env.local','--experimental-strip-types','scripts/pilot-access.mjs'],
    input=json.dumps(request_data,ensure_ascii=False,separators=(",",":")).encode(),capture_output=True,cwd=P,timeout=120 if command=='workspace' else 12,check=True)
  data=json.loads(result.stdout)
 except (OSError,subprocess.SubprocessError,ValueError):
  return jsonify(error='Account service unavailable. Check Node.js 24 and npm ci.'),503
 response=jsonify(data['body'])
 response.status_code=data['status']
 if 'token' in data:
  response.set_cookie('tli_sqlite',data['token'],httponly=True,samesite='Strict',path='/',
    secure=request.is_secure,max_age=data['sessionSeconds'] if data['token'] else 0)
 return response

@app.before_request
def authorize():
 if not (request.path.startswith('/api/')):return
 if request.path=='/api/session':request.max_content_length=8192
 if (request.host.split(':')[0] not in ('localhost','127.0.0.1') or
     request.headers.get('Sec-Fetch-Site') not in (None,'same-origin','none') or
     request.headers.get('Origin',request.host_url.rstrip('/'))!=request.host_url.rstrip('/') or
     (request.method=='POST' and (request.headers.get('X-TLI-Request')!='1' or not request.is_json))):
  return jsonify(error='Use the local workspace.'),403
 if request.path=='/api/workspace' and not request.cookies.get('tli_sqlite'):
  return jsonify(error='Your session ended. Sign in again.'),401
@app.after_request
def private_response(response):
 response.headers.update({'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
  'Cross-Origin-Resource-Policy':'same-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()'})
 if request.path.startswith('/api/'):response.headers['Cache-Control']='private, no-store'
 return response

@app.route('/api/session',methods=['GET','POST'])
def session_api():
 if request.method!='POST':return check_access('session')
 payload=request.get_json(silent=True)
 if not isinstance(payload,dict):return jsonify(error='Invalid request.'),400
 command=payload.pop('action',None)
 if command not in ('password','request','verify','logout'):return jsonify(error='Invalid action.'),400
 return check_access(command,payload)

@app.post('/api/workspace')
def workspace_api():
 return check_access('workspace',request.get_json(silent=True))

@app.get('/')
def home():
 return send_from_directory(P/'out','index.html')

@app.get('/_next/static/<path:name>')
def assets(name):
 return send_from_directory(P/'out/_next/static',name)

@app.get('/transystem.png')
def company_logo():
 return send_from_directory(P/'out','transystem.png')

if __name__=='__main__':app.run(host='127.0.0.1',port=8050)
