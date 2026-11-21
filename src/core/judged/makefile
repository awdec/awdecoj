CXX = g++
MYSQL_INC = -I/usr/local/mysql/include/mysql -I/usr/include/mysql -I/usr/include/mariadb
MYSQL_LIB = -L/usr/lib/mysql -L/usr/lib64/mysql -L/usr/lib/mariadb -lmariadb

all: judged judged.http judgehub

judged: judged.o
	$(CXX) -Wall -o judged judged.o $(MYSQL_LIB)

judged.o: judged.cc
	$(CXX) -Wall -c -DOJ_USE_MYSQL $(MYSQL_INC) judged.cc

judged.http: judged.cc
	$(CXX) -Wall -o judged.http judged.cc

judgedhub: judgehub.cc
	$(CXX) -Wall -o judgehub judgehub.cc

clean:
	rm -f judged judged.o judged.http judgehub
