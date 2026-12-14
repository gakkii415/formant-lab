#include "world/synthesis.h"
#include <math.h>
const int frames=1000,bins=1025;
static double f[frames],env[frames][bins],noise[frames][bins],out[120000],moved[frames][bins],*ep[frames],*ap[frames],g[frames];
extern "C" double *addr(int i){return i==0?f:i==1?env[0]:i==2?noise[0]:out;}
extern "C" void render(int n,int length,double pitch,double ratio){
 for(int i=0;i<n;i++){
  g[i]=f[i]*pitch;
  ep[i]=moved[i];ap[i]=noise[i];
  for(int j=0;j<bins;j++){
   double hz=j*24000./2048;
   double q=hz<4800?j/ratio:j+(4800./ratio-4800)*(12000.-hz)/7200.*2048/24000;
   int k=(int)q;
   moved[i][j]=(env[i][k]+(env[i][k<1024?k+1:k]-env[i][k])*(q-k));
  }
 }
 Synthesis(g,n,ep,ap,2048,5,24000,length,out);
}
#include <stdlib.h>
void* operator new(size_t n){return malloc(n);}
void* operator new[](size_t n){return malloc(n);}
void operator delete(void *p) noexcept {free(p);}
void operator delete[](void *p) noexcept {free(p);}
void operator delete(void *p,size_t) noexcept {free(p);}
void operator delete[](void *p,size_t) noexcept {free(p);}
